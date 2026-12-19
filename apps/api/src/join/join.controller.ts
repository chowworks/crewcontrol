import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Ip,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common'
import type { Caller } from '../auth/caller'
import { CurrentCaller, SignedInGuard } from '../auth/signed-in.guard'
import { RateLimiter } from '../core/rate-limit'
import { MembershipsService } from '../memberships/memberships.service'
import {
  parseAddOnPick,
  parseClaim,
  parseJoin,
  parsePaymentReport,
  parseSignNow,
} from '../trips/trip-input'
import { PrismaService } from '../prisma/prisma.service'
import { TripsService } from '../trips/trips.service'
import { publicGift } from './gift-link'
import { GiftNotesService, parseGiftNote } from './gift-notes.service'
import { badgeActions, BadgeService, parsePushSignup } from './badge.service'
import { JoinService } from './join.service'

// The join page's endpoints: a signed-in guest's own place on a trip (/t/<slug>/join on the web app).
@Controller('join')
@UseGuards(SignedInGuard)
export class JoinController {
  constructor(
    private readonly join: JoinService,
    private readonly notes: GiftNotesService
  ) {}

  // Per person and trip, so one account can't hammer a trip's sign-ups.
  private readonly limit = new RateLimiter(
    10,
    10 * 60 * 1000,
    'Too many tries. Wait a few minutes.'
  )
  // Add-ons have their own count: someone looking after four travelers may add a few for each.
  private readonly addOnLimit = new RateLimiter(
    40,
    10 * 60 * 1000,
    'Too many tries. Wait a few minutes.'
  )

  // From a gift link (issue #124), ?gift=<secret>: the agreements are worded for the gift, when the caller can claim it.
  @Get(':slug')
  view(
    @Param('slug') slug: string,
    @Query('gift') gift: string | undefined,
    @CurrentCaller() caller: Caller
  ) {
    return this.join.view(slug, caller, typeof gift === 'string' ? gift : undefined)
  }

  @Post(':slug')
  sign(
    @Param('slug') slug: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined
  ) {
    const input = parseJoin(body)
    this.limit.hit(`${slug}|${caller.userId}`)
    return this.join.join(slug, input, caller, { ip: ip ?? '', userAgent: userAgent ?? '' })
  }

  // Adding an add-on after signing (issue #14): a charge on the traveler's balance, no new signature.
  @Post(':slug/add-ons')
  pickAddOn(@Param('slug') slug: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parseAddOnPick(body)
    this.addOnLimit.hit(`${slug}|${caller.userId}`)
    return this.join.pickAddOn(slug, input, caller)
  }

  // Removed as an organizer after taking a spot: signing the trip agreement to keep it (owner's decision, 2026-12-10).
  @Post(':slug/sign')
  signNow(
    @Param('slug') slug: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined
  ) {
    const input = parseSignNow(body)
    this.limit.hit(`${slug}|${caller.userId}`)
    return this.join.signNow(slug, input, caller, { ip: ip ?? '', userAgent: userAgent ?? '' })
  }

  // "That's me": taking over the place someone signed the caller up with (issue #11).
  @Post(':slug/claim')
  claim(
    @Param('slug') slug: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string | undefined
  ) {
    const input = parseClaim(body)
    this.limit.hit(`${slug}|${caller.userId}`)
    return this.join.claim(slug, input, caller, { ip: ip ?? '', userAgent: userAgent ?? '' })
  }

  // A gift link opened by someone already on the trip (issue #124): their place takes the gift.
  @Post(':slug/gift')
  claimGift(@Param('slug') slug: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const token = (body as { gift?: unknown } | null)?.gift
    if (typeof token !== 'string' || token.length < 10 || token.length > 200)
      throw new BadRequestException('Which gift?')
    this.limit.hit(`${slug}|${caller.userId}`)
    return this.join.claimGift(slug, token, caller)
  }

  // Notes for a gifted guest (owner's decisions, 2026-12-06): the trip's gifts that take them, for an accepted guest.
  @Get(':slug/gift-notes')
  giftNotes(@Param('slug') slug: string, @CurrentCaller() caller: Caller) {
    return this.notes.list(slug, caller)
  }

  // The gift the caller claimed here, for their gift video (issue #147).
  @Get(':slug/my-gift')
  myGift(@Param('slug') slug: string) {
    return this.notes.mine(slug)
  }

  @Post(':slug/gift-notes/:giftId')
  addGiftNote(
    @Param('slug') slug: string,
    @Param('giftId') giftId: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    const text = parseGiftNote(body)
    this.limit.hit(`${slug}|${caller.userId}`)
    return this.notes.add(slug, giftId, text, caller)
  }

  @Delete(':slug/gift-notes/notes/:noteId')
  removeGiftNote(
    @Param('slug') slug: string,
    @Param('noteId') noteId: string,
    @CurrentCaller() caller: Caller
  ) {
    return this.notes.remove(slug, noteId, caller)
  }

  @Post(':slug/payments')
  report(@Param('slug') slug: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parsePaymentReport(body)
    this.limit.hit(`${slug}|${caller.userId}`)
    return this.join.reportPayment(slug, input, caller)
  }
}

// The signed-in person's red count: what needs them on the trips they run, and payments due on the trips they joined.
@Controller('me')
@UseGuards(SignedInGuard)
export class MeController {
  constructor(
    private readonly join: JoinService,
    private readonly badge: BadgeService,
    private readonly memberships: MembershipsService
  ) {}

  /** `badge=1`: asked by the app on a Home Screen, which sets its icon's badge to this count. */
  @Get('actions')
  async actions(@CurrentCaller() caller: Caller, @Query('badge') badge?: string) {
    const actions = await this.join.myActions(caller)
    if (badge !== '1') return actions
    const paid = await this.memberships.has(caller.userId, 'home_screen_badge')
    const { total } = badgeActions(actions, paid)
    await this.badge.seen(caller.userId, total)
    return { ...actions, badge: total }
  }

  // The Home Screen badge (owner's ask, 2026-12-15): the key a phone signs up with, null where push isn't set up.
  @Get('badge')
  badgeKey() {
    return { publicKey: this.badge.publicKey() }
  }

  @Post('badge')
  async badgeOn(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    if (!this.badge.publicKey()) throw new BadRequestException('The badge isn’t available here yet')
    const signup = parsePushSignup(body)
    const { total } = await this.badge.countFor(caller.userId)
    await this.badge.signUp(caller.userId, signup, total)
    return { total }
  }

  @Post('badge/off')
  async badgeOff(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    const endpoint = (body as { endpoint?: unknown } | null)?.endpoint
    if (typeof endpoint !== 'string') throw new BadRequestException('Say which phone')
    await this.badge.remove(caller.userId, endpoint)
  }
}

// A gift link opened before signing in (issue #124): who it's for and from, the note, and the trip. Found only by its
// secret; tries are limited so nobody can guess one.
@Controller('public/gifts')
export class PublicGiftsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trips: TripsService
  ) {}

  private readonly limit = new RateLimiter(
    60,
    10 * 60 * 1000,
    'Too many tries. Wait a few minutes.'
  )

  @Get(':token')
  async get(@Param('token') token: string, @Ip() ip: string) {
    this.limit.hit(ip ?? '')
    const gift = await publicGift(this.prisma, this.trips, token)
    if (!gift) throw new NotFoundException('Gift not found')
    return gift
  }
}
