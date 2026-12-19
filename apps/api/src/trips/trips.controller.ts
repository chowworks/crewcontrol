import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common'
import type { Response } from 'express'
import { RateLimiter } from '../core/rate-limit'
import type { Caller } from '../auth/caller'
import { runAsPublic } from '../core/tenant-context'
import { ClerkService } from '../auth/clerk.service'
import { MembershipsService } from '../memberships/memberships.service'
import { AdminOnly, CurrentCaller, SignedInGuard } from '../auth/signed-in.guard'
import { addOnsChanged } from './add-ons'
import {
  parseAdjustment,
  parseGift,
  parseExpense,
  parseOrganizerGoing,
  parseGuestUpdate,
  parseOrganizerRequest,
  parsePaymentDecision,
  parsePaymentLog,
  parseRooms,
  parseSlug,
  parseSystemSettings,
  newOrganizerOnlyDates,
  parseTripInput,
  parseTripPerson,
  parseTripRole,
  waitlistBufferOf,
} from './trip-input'
import { parseTripCopy } from './trip-copy'
import { parseEarlyAccess } from '../contact/early-access-input'
import { OrganizerTermsGuard } from '../terms/organizer-terms.guard'
import type { OrganizerRequest, PaymentMethod, TripKeyDate } from './trip-types'
import { splitsWaysToPay } from './trip-types'
import { ExpensesService } from './expenses.service'
import { parseApplyRoomPlan, parseRoomPlanLayout, parseShareRoomPlan } from './room-plan-input'
import { RoomPlanService } from './room-plan.service'
import { PeopleService } from './people.service'
import { TripDeletionService } from './trip-deletion.service'
import { TripExportService } from './trip-export.service'
import { TripsService } from './trips.service'

// Organizer endpoints: signed in with Clerk, the Organizer Terms accepted, and only for the caller's own trips
// (admins: every trip).
@Controller('trips')
@UseGuards(SignedInGuard, OrganizerTermsGuard)
export class TripsController {
  constructor(
    private readonly trips: TripsService,
    private readonly people: PeopleService,
    private readonly expenses: ExpensesService,
    private readonly roomPlans: RoomPlanService,
    private readonly clerk: ClerkService,
    private readonly deletion: TripDeletionService,
    private readonly exports: TripExportService,
    private readonly memberships: MembershipsService
  ) {}

  /** Gifting is a paid feature (owner's decision, 2026-12-06): new gifts need it; gifts already given keep working. */
  private async giftsOn(id: string): Promise<void> {
    if (!(await this.memberships.tripHas(id, 'gifts')))
      throw new ForbiddenException('Gifting a spot is a paid feature')
  }

  @Get()
  async list(@CurrentCaller() caller: Caller) {
    // Trips the caller was invited to before they first signed in show up here.
    await this.people.claimInvites(caller)
    return withOwnerNames(await this.trips.list(caller), this.clerk)
  }

  /**
   * Key dates only organizers see are a paid feature (issue #117): ticking one needs it; dates ticked already keep
   * working (and stay hidden from guests) when the trip loses it. A new trip has it when its creator, its first owner,
   * does.
   */
  private async organizerDatesOn(
    before: TripKeyDate[],
    after: TripKeyDate[],
    has: () => Promise<boolean>
  ): Promise<void> {
    if (newOrganizerOnlyDates(before, after).length > 0 && !(await has()))
      throw new ForbiddenException('Key dates only organizers see are a paid feature')
  }

  /**
   * Some payments paid a different way (a paid feature, split_payments): a trip that doesn't split its payments can't
   * start without it. One that already does keeps working, so a trip whose owner lost the feature still saves.
   */
  private async splitPaymentsOn(
    before: PaymentMethod[],
    after: PaymentMethod[],
    has: () => Promise<boolean>
  ): Promise<void> {
    const splits = (m: PaymentMethod[]) =>
      splitsWaysToPay(m) || m.some((x) => x.payee !== undefined)
    if (splits(after) && !splits(before) && !(await has()))
      throw new ForbiddenException('Some payments paid a different way is a paid feature')
  }

  @Post()
  async create(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parseTripInput(body)
    await this.organizerDatesOn([], input.keyDates, () =>
      this.memberships.has(caller.userId, 'organizer_dates')
    )
    await this.splitPaymentsOn([], input.paymentMethods, () =>
      this.memberships.has(caller.userId, 'split_payments')
    )
    if (input.addOns.length && !(await this.memberships.has(caller.userId, 'add_ons')))
      throw new ForbiddenException('Add-ons is a paid feature')
    return this.trips.create(input, caller, parseSlug(body))
  }

  // Copy a trip as a new draft (issue #177): its owners only, and only someone who may start trips.
  @Post(':id/copy')
  copy(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.trips.copy(id, parseTripCopy(body), caller)
  }

  @Get(':id')
  get(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.get(id, caller)
  }

  // The cover photo's bytes for the trip flyer, which the browser draws; nothing when the browser can load it itself.
  @Get(':id/flyer-cover')
  async flyerCover(
    @Param('id') id: string,
    @CurrentCaller() caller: Caller,
    @Res({ passthrough: true }) res: Response
  ) {
    const photo = await this.trips.coverPhoto(id, caller)
    if (!photo) {
      res.status(204)
      return
    }
    return new StreamableFile(photo.bytes, { type: photo.type })
  }

  // Download everything: the signed agreements as PDFs and the photos, as a zip the browser adds the rest to.
  @Get(':id/export-files')
  async exportFiles(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return new StreamableFile(await this.exports.files(id, caller), { type: 'application/zip' })
  }

  // The agreement as this trip's guests would sign it today (read-only: organizers can't edit it).
  @Get(':id/agreement')
  agreement(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.agreement(id, caller)
  }

  @Get(':id/guests/:guestId/agreement')
  guestAgreement(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.guestAgreement(id, guestId, caller)
  }

  @Get(':id/log')
  log(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.log(id, caller)
  }

  @Get(':id/guests/:guestId/history')
  guestHistory(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.guestHistory(id, guestId, caller)
  }

  @Get(':id/rooms')
  rooms(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.getRooms(id, caller)
  }

  @Put(':id/rooms')
  setRooms(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.trips.setRooms(id, parseRooms(body), caller)
  }

  // An organizer going on their own trip (issue #53): they take a spot as an accepted guest, and can give it back.
  @Post(':id/going')
  goingToo(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.trips.goingToo(id, parseOrganizerGoing(body), caller)
  }

  @Delete(':id/going')
  notGoing(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.notGoing(id, caller)
  }

  @Patch(':id/guests/:guestId')
  updateGuest(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.updateGuest(id, guestId, parseGuestUpdate(body), caller)
  }

  // A guest added by mistake, taken off the trip completely (issue #131): only when no money was ever recorded.
  @Delete(':id/guests/:guestId')
  removeGuest(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.removeGuest(id, guestId, caller)
  }

  // A reported payment: it arrived, it didn't, or undo that.
  @Patch(':id/payments/:paymentId')
  decidePayment(
    @Param('id') id: string,
    @Param('paymentId') paymentId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.decidePayment(id, paymentId, parsePaymentDecision(body), caller)
  }

  // A payment the organizer saw arrive (handed over in person), logged as confirmed.
  @Post(':id/guests/:guestId/payments')
  logPayment(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.logPayment(id, guestId, parsePaymentLog(body), caller)
  }

  // A credit or charge on a guest's balance, with a reason (issue #17); removing one keeps it, marked removed.
  @Post(':id/guests/:guestId/adjustments')
  addAdjustment(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.addAdjustment(id, guestId, parseAdjustment(body), caller)
  }

  // A guest's room costs more or less than they signed (issue #30): charge or credit the difference, or leave it.
  @Post(':id/guests/:guestId/room-price')
  settleRoomPrice(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    const adjust = (body as { adjust?: unknown } | null)?.adjust
    if (typeof adjust !== 'boolean')
      throw new BadRequestException('Say whether to adjust the balance')
    return this.trips.settleRoomPrice(id, guestId, adjust, caller)
  }

  // A spot given as a gift (issue #124): a private link that holds a spot; cancelling one opens the spot again.
  @Post(':id/gifts')
  async giveGift(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parseGift(body)
    await this.giftsOn(id)
    return this.trips.giveGift(id, input, caller)
  }

  @Delete(':id/gifts/:giftId')
  cancelGift(
    @Param('id') id: string,
    @Param('giftId') giftId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.cancelGift(id, giftId, caller)
  }

  // "Gift this spot" for someone already on the trip: a gift covers what they have left to pay.
  @Post(':id/guests/:guestId/gift')
  async giftGuest(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @CurrentCaller() caller: Caller
  ) {
    await this.giftsOn(id)
    return this.trips.giftGuest(id, guestId, caller)
  }

  @Delete(':id/adjustments/:adjustmentId')
  removeAdjustment(
    @Param('id') id: string,
    @Param('adjustmentId') adjustmentId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.removeAdjustment(id, adjustmentId, caller)
  }

  // Trip Financials' vendor expenses: what the organizer pays out, recorded only.
  @Get(':id/expenses')
  listExpenses(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.expenses.list(id, caller)
  }

  /** Mark done, or Undo, on a key date only organizers see, from Trip Control's Actions (issue #117). */
  @Put(':id/key-dates/done')
  keyDateDone(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const b = (body ?? {}) as { date?: unknown; label?: unknown; done?: unknown }
    if (typeof b.date !== 'string' || typeof b.label !== 'string' || typeof b.done !== 'boolean')
      throw new BadRequestException('Expected a date, its words and done')
    return this.trips.setKeyDateDone(id, { date: b.date, label: b.label }, b.done, caller)
  }

  @Post(':id/expenses')
  addExpense(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.expenses.add(id, parseExpense(body), caller)
  }

  @Put(':id/expenses/:expenseId')
  updateExpense(
    @Param('id') id: string,
    @Param('expenseId') expenseId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.expenses.update(id, expenseId, parseExpense(body), caller)
  }

  @Delete(':id/expenses/:expenseId')
  removeExpense(
    @Param('id') id: string,
    @Param('expenseId') expenseId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.expenses.remove(id, expenseId, caller)
  }

  // The paid features the trip has (issue #90): those of any of its owners.
  @Get(':id/features')
  features(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.roomPlans.features(id, caller)
  }

  // The room planner's draft (issue #93, paid): read, save, see what applying would do, and apply it.
  @Get(':id/room-plan')
  roomPlan(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.roomPlans.get(id, caller)
  }

  @Put(':id/room-plan')
  saveRoomPlan(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.roomPlans.save(id, parseRoomPlanLayout(body), caller)
  }

  @Get(':id/room-plan/moves')
  roomPlanMoves(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.roomPlans.preview(id, caller)
  }

  @Post(':id/room-plan/apply')
  @HttpCode(200)
  applyRoomPlan(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.roomPlans.apply(id, parseApplyRoomPlan(body), caller)
  }

  // Sharing the plan with accepted guests: when there's nothing to apply, and stopping.
  @Post(':id/room-plan/share')
  @HttpCode(200)
  shareRoomPlan(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.roomPlans.share(id, parseShareRoomPlan(body), caller)
  }

  @Delete(':id/room-plan/share')
  unshareRoomPlan(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.roomPlans.unshare(id, caller)
  }

  // Owners only, from the Danger zone (issue #141): the trip's own waitlist buffer, or null for System Settings'.
  @Put(':id/waitlist-buffer')
  setWaitlistBuffer(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    const percent = waitlistBufferOf((body as { percent?: unknown } | null)?.percent)
    return this.trips.setWaitlistBuffer(id, percent, caller)
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parseTripInput(body)
    if (input.keyDates.some((k) => k.organizersOnly))
      await this.organizerDatesOn((await this.trips.get(id, caller)).keyDates, input.keyDates, () =>
        this.memberships.tripHas(id, 'organizer_dates')
      )
    if (splitsWaysToPay(input.paymentMethods) || input.paymentMethods.some((m) => m.payee))
      await this.splitPaymentsOn(
        (await this.trips.get(id, caller)).paymentMethods,
        input.paymentMethods,
        () => this.memberships.tripHas(id, 'split_payments')
      )
    // Add-ons are a paid feature (issue #14): a trip that lost it can still take them off, never add or change one.
    if (
      input.addOns.length &&
      addOnsChanged((await this.trips.get(id, caller)).addOns, input.addOns) &&
      !(await this.memberships.tripHas(id, 'add_ons'))
    )
      throw new ForbiddenException('Add-ons is a paid feature')
    return this.trips.update(id, input, caller, parseSlug(body))
  }

  // The trip's People screen: who runs it. Its owners add, change and remove them.
  // Owners only: hidden at once, erased for good 30 days later unless an owner restores it.
  @Delete(':id')
  remove(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.deletion.remove(id, caller)
  }

  @Post(':id/restore')
  @HttpCode(204)
  restore(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.deletion.restore(id, caller)
  }

  @Get(':id/people')
  listPeople(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.people.list(id, caller, false)
  }

  @Post(':id/people')
  addPerson(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.people.add(id, parseTripPerson(body), caller, false)
  }

  @Patch(':id/people/:userId')
  setPersonRole(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.setRole(id, userId, parseTripRole(body), caller, false)
  }

  @Patch(':id/invites/:email')
  setInviteRole(
    @Param('id') id: string,
    @Param('email') email: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.setInviteRole(id, email.toLowerCase(), parseTripRole(body), caller, false)
  }

  @Delete(':id/invites/:email')
  cancelInvite(
    @Param('id') id: string,
    @Param('email') email: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.cancelInvite(id, email.toLowerCase(), caller, false)
  }

  @Delete(':id/people/:userId')
  removePerson(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.remove(id, userId, caller, false)
  }
}

@Controller('public/trips')
export class PublicTripsController {
  constructor(private readonly trips: TripsService) {}

  // Joining needs sign-in: see join/join.controller.ts.
  @Get(':slug')
  get(@Param('slug') slug: string) {
    return runAsPublic(() => this.trips.getPublic(slug))
  }
}

// Whether Travel HQ is in its limited preview (System Settings), which the web app needs before anyone signs in.
@Controller('public/settings')
export class PublicSettingsController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  async get() {
    const { limitedPreview } = await runAsPublic(() => this.trips.settings())
    return { limitedPreview }
  }
}

@Controller('public/sample-trips')
export class SampleTripsController {
  constructor(private readonly trips: TripsService) {}

  @Get()
  list() {
    return runAsPublic(() => this.trips.listSamples())
  }
}

/**
 * The Admin toolbox: every trip, and seating the admin on one so it can open it as a member (as an organizer, or as
 * the owner of a trip that has none). The database logs each seat (TripMember_9_admin_logged).
 */
@Controller('admin')
@UseGuards(SignedInGuard)
@AdminOnly()
export class AdminController {
  constructor(
    private readonly trips: TripsService,
    private readonly people: PeopleService,
    private readonly expenses: ExpensesService,
    private readonly roomPlans: RoomPlanService,
    private readonly clerk: ClerkService
  ) {}

  // The Metrics page: people, trips and payments, counts and totals only.
  @Get('metrics')
  metrics() {
    return this.trips.metrics()
  }

  @Get('trips')
  async allTrips() {
    return withOwnerNames(await this.trips.listAll(), this.clerk)
  }

  // Any trip, read-only and without a seat (owner's decision, 2026-10-28): the Admin toolbox's Edit and Control panel.
  // A plain look is not logged; to change the trip the admin adds itself on its People screen, which is.
  @Get('trips/:id')
  trip(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.get(id, caller, true)
  }

  @Get('trips/:id/expenses')
  tripExpenses(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.expenses.list(id, caller, true)
  }

  @Get('trips/:id/room-plan')
  tripRoomPlan(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.roomPlans.get(id, caller, true)
  }

  @Get('trips/:id/features')
  tripFeatures(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.roomPlans.features(id, caller, true)
  }

  @Get('trips/:id/rooms')
  tripRooms(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.getRooms(id, caller, true)
  }

  @Get('trips/:id/agreement')
  tripAgreement(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.agreement(id, caller, true)
  }

  @Get('trips/:id/log')
  tripLog(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.trips.log(id, caller, true)
  }

  @Get('trips/:id/guests/:guestId/agreement')
  tripGuestAgreement(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.guestAgreement(id, guestId, caller, true)
  }

  @Get('trips/:id/guests/:guestId/history')
  tripGuestHistory(
    @Param('id') id: string,
    @Param('guestId') guestId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.trips.guestHistory(id, guestId, caller, true)
  }

  @Post('trips/:id/seat')
  seat(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const asOwner = (body as { asOwner?: unknown } | null)?.asOwner === true
    return this.trips.seat(id, caller, asOwner)
  }

  // The trip's People screen: who runs it. Its owners add, change and remove them (here, the admin, on any trip).
  @Get('trips/:id/people')
  listPeople(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.people.list(id, caller, true)
  }

  @Post('trips/:id/people')
  addPerson(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.people.add(id, parseTripPerson(body), caller, true)
  }

  @Patch('trips/:id/people/:userId')
  setPersonRole(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.setRole(id, userId, parseTripRole(body), caller, true)
  }

  @Patch('trips/:id/invites/:email')
  setInviteRole(
    @Param('id') id: string,
    @Param('email') email: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.setInviteRole(id, email.toLowerCase(), parseTripRole(body), caller, true)
  }

  @Delete('trips/:id/invites/:email')
  cancelInvite(
    @Param('id') id: string,
    @Param('email') email: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.cancelInvite(id, email.toLowerCase(), caller, true)
  }

  @Delete('trips/:id/people/:userId')
  removePerson(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.people.remove(id, userId, caller, true)
  }

  // What people asked for (other refund terms, early access), newest first, with who asked.
  @Get('requests')
  async requests() {
    const [rows, early] = await Promise.all([
      this.trips.listRequests(),
      this.trips.listEarlyAccess(),
    ])
    const people = await this.clerk.people([
      ...new Set([
        ...rows.map((r) => r.userId),
        ...early.flatMap((r) => (r.referredByUserId ? [r.referredByUserId] : [])),
      ]),
    ])
    const requests = rows.map((r): OrganizerRequest => ({
      id: r.id,
      kind: r.kind as OrganizerRequest['kind'],
      feature: (r.feature ?? '') as OrganizerRequest['feature'],
      userName: people.get(r.userId)?.name ?? 'Unknown',
      userEmail: people.get(r.userId)?.email ?? '',
      tripName: r.tripName,
      text: r.text,
      createdAt: r.createdAt.toISOString(),
      referredBy: '',
      approved: false,
    }))
    // Early access comes from a public form, so the name and email are as typed.
    const asks = early.map((r): OrganizerRequest => ({
      id: r.id,
      kind: 'early_access',
      feature: '',
      userName: r.name,
      userEmail: r.email,
      tripName: '',
      text: r.note,
      createdAt: r.createdAt.toISOString(),
      referredBy: r.referredByUserId ? (people.get(r.referredByUserId)?.name ?? 'Unknown') : '',
      approved: Boolean(r.approvedAt),
    }))
    return [...requests, ...asks].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  // Approve an early access request, or undo it: whoever signs in with its email may then start trips (issue #39).
  @Put('requests/:id/approved')
  @HttpCode(204)
  async approveEarlyAccess(@Param('id') id: string, @Body() body: unknown) {
    const approved = (body as { approved?: unknown } | null)?.approved
    if (typeof approved !== 'boolean')
      throw new BadRequestException('approved must be true or false')
    await this.trips.setEarlyAccessApproved(id, approved)
  }

  // System Settings: app-wide values (for now, the waitlist buffer).
  @Get('settings')
  settings() {
    return this.trips.settings()
  }

  @Put('settings')
  setSettings(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.trips.setSettings(parseSystemSettings(body), caller)
  }
}

/** A trip list with its owners' names from Clerk in place of their ids (Your trips and Trip admin alike). */
async function withOwnerNames<T extends { ownerIds: string[] }>(trips: T[], clerk: ClerkService) {
  const names = await clerk.names([...new Set(trips.flatMap((t) => t.ownerIds))])
  return trips.map(({ ownerIds, ...t }) => ({
    ...t,
    ownerName: ownerIds.length ? ownerIds.map((id) => names.get(id) ?? 'Unknown').join(', ') : null,
  }))
}

// Organizers asking for what Travel HQ doesn't do yet (other refund terms) or referring someone: kept for the team.
@Controller('requests')
@UseGuards(SignedInGuard)
export class RequestsController {
  constructor(private readonly trips: TripsService) {}

  // A few per person every ten minutes is plenty for a suggestion box.
  private readonly limit = new RateLimiter(
    5,
    10 * 60 * 1000,
    'Too many requests. Try again in a few minutes.'
  )

  @Post()
  @HttpCode(204)
  async add(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parseOrganizerRequest(body)
    this.limit.hit(caller.userId)
    await this.trips.addRequest(input, caller)
  }

  // Someone who runs a trip refers a person to start their own (issue #39); the admin approves it.
  @Post('referrals')
  @HttpCode(204)
  async refer(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    const { name, email, note } = parseEarlyAccess(body)
    this.limit.hit(caller.userId)
    await this.trips.refer({ name, email, note }, caller)
  }

  // Whether New trip opens the editor or the limited preview page for the caller.
  @Get('can-start-trips')
  async canStartTrips(@CurrentCaller() caller: Caller) {
    return { allowed: await this.trips.canStartTrips(caller) }
  }
}
