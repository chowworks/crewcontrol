import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { botRequestSummary } from '../core/bot-request-log'
import { runAsSystem } from '../core/tenant-context'
import {
  isPhotoRef,
  photoBucket,
  photoUrl,
  withCoverLink,
  withPhotoLinks,
} from '../photos/photo-bucket'
import { PrismaService, rlsActive } from '../prisma/prisma.service'
import {
  drawPreview,
  photoData,
  previewIsCurrent,
  previewName,
  type PreviewFacts,
} from './trip-preview'
import { forwardTo } from '../receipts/receipts-config'
import { reportedTwin } from '../receipts/place-receipt'
import { agreementPreview, money } from '../join/agreement'
import { newGiftToken } from '../join/gift-link'
import { sendText } from '../join/send-text'
import { EmailsService } from '../messaging/emails.service'
import { MembershipsService } from '../memberships/memberships.service'
import type { EmailContext } from '../messaging/email-template'
import { addOnRefusal } from './add-ons'
import {
  addOnsOf,
  eraseOn,
  optionsOf,
  shortName,
  toOrganizerTrip,
  toPublicTrip,
  toSignedAgreement,
  toTripSummary,
  type PublicGuestRow,
} from './trip-mapper'
import { publicPlan, type SharedPlanCopy } from './shared-plan'
import type {
  AgreementPreview,
  BalanceAdjustmentInput,
  BedType,
  GiftInput,
  GuestEvent,
  Guest,
  GuestUpdate,
  AdminMetrics,
  OrganizerTrip,
  Payment,
  PaymentDecision,
  PaymentLog,
  PublicTrip,
  EarlyAccessInput,
  OrganizerRequestInput,
  SignedAgreement,
  SystemSettings,
  TripChange,
  TripInput,
  TripKeyDate,
  TripLogEntry,
  TripPhoto,
  QuestionStatus,
  RoomPlanLayout,
  MyTripPlace,
  TripRole,
  TripRoom,
  TripSummary,
} from './trip-types'
import { makeSlug } from './slug'
import { copiedPlanLayout, copiedTrip, type TripCopyInput } from './trip-copy'
import { splitName } from './trip-input'
import { recordChange, roomChanges, tripChanges, type RoomState } from './trip-changes'
import {
  paymentPlan,
  ROOMS_PRICED_APART,
  roomsPricedApart,
  openGifts,
  totalDueCents,
  tripActionCount,
  tripFull,
  tripStarted,
  tripToday,
  PAID_FEATURES,
} from './trip-types'

/** A chosen trip link that another trip already has reads as a 409 the editor can show as it is. */
async function uniqueSlug<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
      throw new ConflictException('That trip link is taken. Try another.')
    throw err
  }
}

/** How long after "Not received" the guest is emailed about it, so the toast's Undo can call it off (owner's ask). */
export const NOT_RECEIVED_EMAIL_DELAY_MS = 60 * 1000

export const withGuests = {
  // Who runs the trip: an organizer going counts as one only while on this list (trip-mapper goingRole).
  members: { select: { userId: true } },
  guests: {
    orderBy: { createdAt: 'asc' },
    include: { agreement: true, payments: true, adjustments: true },
  },
  rooms: { orderBy: { position: 'asc' } },
  forwardedReceipts: { where: { status: 'unmatched' }, orderBy: { receivedAt: 'asc' } },
  payerAddresses: { orderBy: { createdAt: 'asc' } },
  // Each question nobody answered is one of Trip Control's Actions (issue #13).
  questions: { where: { status: 'waiting' }, select: { id: true } },
  // Each open trip change request is one too (issue #82).
  changeRequests: {
    where: { status: 'open' },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  },
  // Each vendor payment due soon or overdue is one too (issue #116).
  expenses: {
    where: { paidOn: null, dueOn: { not: null } },
    orderBy: [{ dueOn: 'asc' }, { createdAt: 'asc' }],
  },
  // The gifts given (issue #124): open ones hold a spot.
  gifts: {
    where: { cancelledAt: null },
    orderBy: { createdAt: 'desc' },
    // The notes guests left for each (owner's decisions, 2026-12-06).
    include: { notes: { orderBy: { createdAt: 'asc' } } },
  },
  // The late payment emails (issue #170): a guest emailed in the last 24 hours leaves Actions until then.
  reminderSends: {
    where: { OR: [{ key: { startsWith: 'nudge:' } }, { key: { contains: ':late' } }] },
    select: { guestId: true, key: true, sentAt: true },
  },
} satisfies Prisma.TripInclude

/** What a money step on a trip that doesn't collect payments (issue #153) answers. */
export const NO_PAYMENTS = 'This trip doesn’t collect payments.'

function data(input: TripInput) {
  return {
    ...input,
    photos: input.photos as unknown as Prisma.InputJsonValue,
    highlights: input.highlights as unknown as Prisma.InputJsonValue,
    keyDates: input.keyDates as unknown as Prisma.InputJsonValue,
    sections: input.sections as unknown as Prisma.InputJsonValue,
    addOns: input.addOns as unknown as Prisma.InputJsonValue,
    itinerary: input.itinerary as unknown as Prisma.InputJsonValue,
    paymentDueDates: input.paymentDueDates as unknown as Prisma.InputJsonValue,
    paymentShares: input.paymentShares ?? Prisma.DbNull,
    paymentMethods: input.paymentMethods as unknown as Prisma.InputJsonValue,
    options: input.options as unknown as Prisma.InputJsonValue,
  }
}

@Injectable()
export class TripsService {
  private readonly logger = new Logger('TripsService')

  constructor(
    private readonly prisma: PrismaService,
    private readonly clerk: ClerkService,
    private readonly emails: EmailsService,
    // Whether a trip has a paid feature (add-ons on its public page, issue #14). Optional for the specs that build
    // the service by hand: without it, guests see no add-ons.
    @Optional() private readonly memberships?: MembershipsService
  ) {}

  /** The system settings (one row), as the Admin toolbox's System Settings shows them. */
  async settings(): Promise<SystemSettings> {
    const row = await this.prisma.systemSettings.findUnique({ where: { id: 1 } })
    return {
      waitlistBufferPercent: row?.waitlistBufferPercent ?? 10,
      limitedPreview: row?.limitedPreview ?? true,
      alertWindowHours: row?.alertWindowHours ?? 4,
    }
  }

  /** The admin changes the system settings; the database refuses anyone else (SystemSettings policies). */
  async setSettings(input: SystemSettings, caller: Caller): Promise<SystemSettings> {
    await this.prisma.systemSettings.update({
      where: { id: 1 },
      data: { ...input, updatedAt: new Date(), updatedByUserId: caller.userId },
    })
    return this.settings()
  }

  /**
   * An organizer asks for something Travel HQ doesn't do yet (other refund terms), in their words, with the trip
   * they were setting up when it's one of theirs. Kept for the Travel HQ team; only the admin reads them.
   */
  async addRequest(input: OrganizerRequestInput, caller: Caller): Promise<void> {
    const trip = input.tripId
      ? await this.prisma.trip.findFirst({
          where: {
            id: input.tripId,
            deletedAt: null,
            members: { some: { userId: caller.userId } },
          },
          select: { id: true, name: true },
        })
      : null
    // Asking again for the same paid feature adds nothing: support was told the first time.
    if (input.kind === 'feature_access') {
      const asked = await runAsSystem(() =>
        this.prisma.organizerRequest.count({
          where: { kind: 'feature_access', userId: caller.userId, feature: input.feature },
        })
      )
      if (asked) return
    }
    // Written without reading it back: only the admin reads requests, and create() would read the new row.
    await this.prisma.organizerRequest.createMany({
      data: {
        kind: input.kind,
        userId: caller.userId,
        tripId: trip?.id ?? null,
        tripName: trip?.name ?? '',
        text: input.text,
        feature: input.feature ?? null,
      },
    })
    if (input.kind === 'feature_access' && input.feature) {
      const who = await this.clerk.contact(caller.userId)
      if (who.email)
        this.emails.alertFeatureAccess({
          ...who,
          feature: PAID_FEATURES.find((f) => f.key === input.feature)?.title ?? input.feature,
          text: input.text,
        })
    }
  }

  /** Every request, newest first, for the Admin toolbox (who asked comes from sign-in, by user id). */
  async listRequests() {
    return this.prisma.organizerRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })
  }

  /** Every early access request from the limited preview page, newest first, for the Admin toolbox. */
  async listEarlyAccess() {
    return this.prisma.earlyAccessRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })
  }

  /**
   * Someone who runs a trip refers a person (issue #39): an early access request tagged with who referred them, for
   * the admin to approve. Referring someone already on the list tags their request, unless someone referred them first.
   * Trusted work, because only the admin reads the list.
   */
  async refer(input: EarlyAccessInput, caller: Caller): Promise<void> {
    const runs = await this.prisma.tripMember.count({
      where: { userId: caller.userId, trip: { deletedAt: null } },
    })
    if (!(await this.settings()).limitedPreview)
      throw new ForbiddenException(
        'Travel HQ is open to everyone now, so there is nobody to refer.'
      )
    if (!runs && !caller.isAdmin)
      throw new ForbiddenException('Only people who run a trip on Travel HQ can refer someone.')
    const { name, email, note } = input
    const referrer = (await this.clerk.people([caller.userId])).get(caller.userId)
    await runAsSystem(async () => {
      await this.prisma.earlyAccessRequest.createMany({
        data: { name, email, note, referredByUserId: caller.userId },
        skipDuplicates: true,
      })
      await this.prisma.earlyAccessRequest.updateMany({
        where: { email, referredByUserId: null },
        data: { referredByUserId: caller.userId },
      })
    })
    this.emails.alertEarlyAccess({
      name,
      email,
      note,
      referredBy: { name: referrer?.name ?? 'Someone', email: referrer?.email ?? '' },
    })
  }

  /** The admin approves an early access request, or undoes it. */
  async setEarlyAccessApproved(id: string, approved: boolean): Promise<void> {
    const { count } = await this.prisma.earlyAccessRequest.updateMany({
      where: { id },
      data: { approvedAt: approved ? new Date() : null },
    })
    if (!count) throw new NotFoundException('Request not found')
  }

  /** Whether the caller may start trips: an admin, or someone whose verified email the admin approved for early access. */
  async canStartTrips(caller: Caller): Promise<boolean> {
    if (caller.isAdmin || !(await this.settings()).limitedPreview) return true
    const emails = await this.clerk.verifiedEmails(caller.userId)
    if (!emails.length) return false
    const approved = await runAsSystem(() =>
      this.prisma.earlyAccessRequest.count({
        where: { email: { in: emails }, approvedAt: { not: null } },
      })
    )
    return approved > 0
  }

  private async waitlistBufferPercent(): Promise<number> {
    return (await this.settings()).waitlistBufferPercent
  }

  /**
   * The trips the caller works on (their TripMember rows). Row-level security draws the same line in the database;
   * the filter here keeps it while the API still connects as the owner. Admins see every trip in the Admin toolbox.
   */
  /**
   * The caller's trips, listed the way the Admin toolbox lists every trip: owners and sign-up counts. Trips they own and
   * deleted are listed too, until they're erased, so an owner can restore one.
   */
  async list(caller: Caller) {
    const rows = await this.prisma.trip.findMany({
      where: { deletedAt: null, members: { some: { userId: caller.userId } } },
      orderBy: { startDate: 'asc' },
      include: ownerIds,
    })
    // The caller is a member of each, so it reads their guests itself.
    const actions = await this.actionCounts(caller)
    const listed = await withCounts(
      rows,
      await countGuests(
        this.prisma,
        rows.map((r) => r.id)
      )
    )
    // Their seat on each: owner or organizer (the chip on Your trips), never admin access.
    const seats = await this.prisma.tripMember.findMany({
      where: { userId: caller.userId },
      select: { tripId: true, role: true },
    })
    const seat = (id: string): MyTripPlace =>
      seats.some((m) => m.tripId === id && m.role === 'owner') ? 'owner' : 'organizer'
    // What needs the caller on each, as Trip Control's Actions counts it (the red count on Your trips).
    return [
      ...listed.map((t) => ({
        ...t,
        place: seat(t.id),
        actionCount: actions.get(t.id)?.count ?? 0,
      })),
      ...(await this.deletedOf(caller)).map((t) => ({ ...t, place: 'owner' as MyTripPlace })),
      ...(await this.joinedOf(caller, new Set(rows.map((r) => r.id)))),
    ]
  }

  /**
   * The trips the caller joined as a guest, or signed someone else up for, that they don't also run: Your trips lists
   * them with their place on each. Turned down, deleted and sample trips are left out. A guest reads only their own
   * guest rows and the trips they joined; who owns each is trusted work, limited to those trips.
   */
  private async joinedOf(caller: Caller, runs: Set<string>) {
    const mine = await this.prisma.guest.findMany({
      where: {
        OR: [{ userId: caller.userId }, { managedByUserId: caller.userId }],
        status: { not: 'declined' },
        trip: { deletedAt: null, isSample: false },
      },
      select: { tripId: true, userId: true, status: true, waitlistedAt: true, offeredAt: true },
    })
    const places = new Map<string, MyTripPlace>()
    for (const g of mine) {
      if (runs.has(g.tripId)) continue
      const place: MyTripPlace =
        g.userId !== caller.userId
          ? 'signed_up_others'
          : g.status === 'approved'
            ? 'going'
            : g.waitlistedAt && !g.offeredAt
              ? 'waitlist'
              : 'pending'
      // Their own spot says more than the travelers they signed up.
      if ((places.get(g.tripId) ?? 'signed_up_others') === 'signed_up_others')
        places.set(g.tripId, place)
    }
    if (places.size === 0) return []
    const ids = [...places.keys()]
    const rows = await this.prisma.trip.findMany({
      where: { id: { in: ids }, deletedAt: null },
      orderBy: { startDate: 'asc' },
    })
    const owners = await runAsSystem(() =>
      this.prisma.tripMember.findMany({
        where: { tripId: { in: ids }, role: 'owner' },
        orderBy: { createdAt: 'asc' },
        select: { tripId: true, userId: true },
      })
    )
    const listed = await withCounts(
      rows.map((r) => ({ ...r, members: owners.filter((o) => o.tripId === r.id) })),
      []
    )
    // A guest doesn't see the trip's sign-up counts: those are the organizer's.
    return listed.map((t) => ({
      ...t,
      guestCount: 0,
      goingCount: 0,
      interestedCount: 0,
      place: places.get(t.id)!,
    }))
  }

  /**
   * The trips the caller owns that are deleted and not yet erased. A deleted trip is nobody's to read (trips_of_user),
   * so this is trusted work, limited to the caller's own ownerships.
   */
  private deletedOf(caller: Caller) {
    return runAsSystem(async () => {
      const rows = await this.prisma.trip.findMany({
        where: {
          deletedAt: { not: null },
          members: { some: { userId: caller.userId, role: 'owner' } },
        },
        orderBy: { deletedAt: 'desc' },
        include: ownerIds,
      })
      return withCounts(
        rows,
        await countGuests(
          this.prisma,
          rows.map((r) => r.id)
        )
      )
    })
  }

  /**
   * What needs the caller on each trip they work on: the same things Trip Control's Actions lists (guestActions in
   * trip-types), counted, with the trip's name.
   */
  async actionCounts(caller: Caller): Promise<Map<string, { name: string; count: number }>> {
    const rows = await this.prisma.trip.findMany({
      where: { deletedAt: null, members: { some: { userId: caller.userId } } },
      include: withGuests,
    })
    const buffer = await this.waitlistBufferPercent()
    return new Map(
      rows.map((r) => [r.id, { name: r.name, count: tripActionCount(toOrganizerTrip(r, buffer)) }])
    )
  }

  /**
   * A trip the caller works on; anyone else's, or a deleted one, reads as not found. `admin` is true only on the Admin
   * toolbox's routes, where the admin mark reads any trip, deleted ones too, read-only and without a seat (owner's
   * decisions, 2026-10-28 and 2026-10-30).
   */
  async get(id: string, caller: Caller, admin = false): Promise<OrganizerTrip> {
    const row = await this.prisma.trip.findFirst({
      where: admin ? { id } : { id, deletedAt: null, members: { some: { userId: caller.userId } } },
      include: withGuests,
    })
    if (!row) throw new NotFoundException('Trip not found')
    return withPhotoLinks(toOrganizerTrip(row, await this.waitlistBufferPercent(), caller.userId))
  }

  /**
   * The cover photo's bytes, for the flyer the organizer makes in the browser: the photo bucket has no CORS rule, so a
   * browser can't draw a signed link onto a canvas. Null when the cover isn't in the bucket (the browser loads it).
   */
  async coverPhoto(id: string, caller: Caller): Promise<{ bytes: Buffer; type: string } | null> {
    const row = await this.prisma.trip.findFirst({
      where: { id, deletedAt: null, members: { some: { userId: caller.userId } } },
      select: { photos: true },
    })
    if (!row) throw new NotFoundException('Trip not found')
    const ref = (row.photos as unknown as TripPhoto[])[0]?.url
    if (!ref || !isPhotoRef(ref) || !photoBucket()) return null
    const res = await fetch(await photoUrl(ref))
    if (!res.ok) throw new ServiceUnavailableException('The cover photo could not be loaded')
    return {
      bytes: Buffer.from(await res.arrayBuffer()),
      type: res.headers.get('content-type') ?? 'image/jpeg',
    }
  }

  /**
   * A new trip and its owner, the signed-in caller, as one trusted step: under row-level security nobody may create
   * a trip on their own, because its creator cannot see it until their owner row exists (docs/tenant-isolation.md).
   */
  async create(input: TripInput, caller: Caller, slug?: string): Promise<OrganizerTrip> {
    // A limited preview (owner's decision, 2026-10-30): only admins, and people the admin approved for early access,
    // start trips. Everyone keeps running the trips they're already on; the web app shows everyone else the early
    // access page.
    if (!(await this.canStartTrips(caller)))
      throw new ForbiddenException(
        'Travel HQ is in a limited preview: only our team starts trips for now.'
      )
    const previewImage = await this.preview(input, null)
    const row = await uniqueSlug(() =>
      runAsSystem(() =>
        this.prisma.$transaction(async (tx) => {
          const trip = await tx.trip.create({
            data: { ...data(input), previewImage, slug: slug ?? makeSlug(input.name) },
            include: withGuests,
          })
          await tx.tripMember.create({
            data: { tripId: trip.id, userId: caller.userId, role: 'owner' },
          })
          return trip
        })
      )
    )
    return withPhotoLinks(toOrganizerTrip(row, await this.waitlistBufferPercent()))
  }

  /**
   * Copy a trip as a new draft (issue #177): one of the trip's owners, who may start trips, gets an unpublished copy of
   * its setup with every date moved to the new start, and is the copy's only owner. What is copied is in trip-copy.ts.
   * Photos are shared by reference: erasing either trip keeps a photo the other still shows (TripDeletionService).
   */
  async copy(id: string, input: TripCopyInput, caller: Caller): Promise<{ id: string }> {
    if (!(await this.canStartTrips(caller)))
      throw new ForbiddenException(
        'Travel HQ is in a limited preview: only our team starts trips for now.'
      )
    const source = await this.prisma.trip.findFirst({
      where: {
        id,
        deletedAt: null,
        members: { some: { userId: caller.userId, role: 'owner' } },
      },
      include: {
        rooms: { orderBy: { position: 'asc' } },
        questions: { where: { status: 'public' }, orderBy: { position: 'asc' } },
        roomPlan: true,
      },
    })
    if (!source) throw new NotFoundException('Trip not found')
    const copied = copiedTrip(source, input)
    // Add-ons are a paid feature: a copy keeps them only for an owner who has it (issue #14).
    const keepAddOns =
      copied.addOns.length > 0 && (await this.memberships?.has(caller.userId, 'add_ons'))
    const trip = keepAddOns ? copied : { ...copied, addOns: [] }
    const previewImage = await this.preview(trip, null)
    const { made, roomIds } = await uniqueSlug(() =>
      runAsSystem(() =>
        this.prisma.$transaction(async (tx) => {
          const made = await tx.trip.create({
            data: { ...data(trip), previewImage, slug: makeSlug(trip.name) },
          })
          await tx.tripMember.create({
            data: { tripId: made.id, userId: caller.userId, role: 'owner' },
          })
          const roomIds = new Map<string, string>()
          for (const room of source.rooms) {
            const copy = await tx.room.create({
              data: {
                tripId: made.id,
                position: room.position,
                name: room.name,
                beds: room.beds,
                capacity: room.capacity,
                weight: room.weight,
                bedTypes: room.bedTypes,
                minPeople: room.minPeople,
                priceCents: room.priceCents,
                wholeRoomExtraCents: room.wholeRoomExtraCents,
              },
            })
            roomIds.set(room.id, copy.id)
          }
          return { made, roomIds }
        })
      )
    )
    // As the copy's owner now: the floor plan and the answers are a member's to write, not trusted work's.
    await this.prisma.$transaction(async (tx) => {
      if (source.roomPlan)
        await tx.roomPlan.create({
          data: {
            tripId: made.id,
            layout: copiedPlanLayout(
              source.roomPlan.layout as unknown as RoomPlanLayout,
              roomIds
            ) as unknown as Prisma.InputJsonValue,
            updatedByUserId: caller.userId,
          },
        })
      // The answers everyone sees, as the organizer's own entries: who asked stays with the old trip.
      if (source.questions.length)
        await tx.tripQuestion.createMany({
          data: source.questions.map((q) => ({
            tripId: made.id,
            question: q.question,
            answer: q.answer,
            status: 'public',
            position: q.position,
            answeredByName: q.answeredByName,
            answeredAt: new Date(),
          })),
        })
    })
    return { id: made.id }
  }

  async update(
    id: string,
    input: TripInput,
    caller: Caller,
    slug?: string
  ): Promise<OrganizerTrip> {
    const current = await this.get(id, caller)
    // Each guest who signed agreed to the trip's way of giving spots; changing it would break that promise.
    if (input.joinMode !== current.joinMode && current.guests.some((g) => g.signedAt))
      throw new BadRequestException(
        'Guests have signed under the current rules, so who gets a spot can’t change now.'
      )
    // Whether the trip collects payments (issue #153) is fixed once a guest has joined: they joined with a price and an
    // agreement, or with neither. An organizer going on their own trip doesn't count.
    if (
      input.collectsPayments !== current.collectsPayments &&
      current.guests.some((g) => !g.organizer)
    )
      throw new BadRequestException(
        'Guests have joined, so whether this trip collects payments can’t change now.'
      )
    // The same for refunds: each guest who signed agreed to this policy.
    if (input.refundPolicy !== current.refundPolicy && current.guests.some((g) => g.signedAt))
      throw new BadRequestException(
        'Guests have signed under the current refund terms, so they can’t change now.'
      )
    const rooms = await this.prisma.room.findMany({ where: { tripId: id } })
    if (
      input.collectsPayments &&
      roomsPricedApart(rooms, input.costPerPersonCents) &&
      !(input.options.roomChoice && input.options.roomRequired)
    )
      throw new BadRequestException(ROOMS_PRICED_APART)
    // As stored, photos as references: what the trip log compares (owner's decision, 2026-11-01).
    const before = await this.prisma.trip.findUnique({ where: { id } })
    // The trip's own waitlist buffer is changed only from the Danger zone (setWaitlistBuffer), never by the editor.
    input.options.waitlistBufferPercent = before ? optionsOf(before).waitlistBufferPercent : null
    // A date only organizers see keeps its Mark done from Trip Control (issue #117): the editor never sets it.
    input.keyDates = keepDone(
      before ? (before.keyDates as unknown as TripKeyDate[]) : [],
      input.keyDates
    )
    const previewImage = await this.preview(input, before?.previewImage ?? null)
    const row = await uniqueSlug(() =>
      this.prisma.trip.update({
        where: { id },
        data: { ...data(input), previewImage, ...(slug && { slug }) },
        include: withGuests,
      })
    )
    if (before?.previewImage && before.previewImage !== previewImage)
      await this.removePreview(before.previewImage)
    await recordChange(this.prisma, id, caller, () => {
      const fields = before ? tripChanges(before, row) : []
      return fields.length ? { what: 'trip', fields } : null
    })
    return withPhotoLinks(toOrganizerTrip(row, await this.waitlistBufferPercent()))
  }

  /**
   * Marks a key date only organizers see done from Trip Control's Actions (issue #117), or not done again (Undo). The
   * date is found by its day and words; one changed since in the editor isn't found.
   */
  async setKeyDateDone(
    id: string,
    which: { date: string; label: string },
    done: boolean,
    caller: Caller,
    now = new Date()
  ): Promise<OrganizerTrip> {
    const current = await this.get(id, caller)
    const at = current.keyDates.findIndex(
      (k) => k.organizersOnly && k.date === which.date && k.label === which.label
    )
    if (at < 0) throw new NotFoundException('That date isn’t on the trip any more')
    const keyDates = current.keyDates.map((k, i) => {
      if (i !== at) return k
      const next: TripKeyDate = { ...k }
      if (done) next.doneOn = tripToday(current.timeZone, now)
      else delete next.doneOn
      return next
    })
    await this.prisma.trip.update({
      where: { id },
      data: { keyDates: keyDates as unknown as Prisma.InputJsonValue },
    })
    return this.get(id, caller)
  }

  /**
   * The trip's own waitlist buffer (issue #141), from the Danger zone: its owners only, null for System Settings'. The
   * database decides who joins the waitlist (trip_waitlisting) and reads it from the trip's options.
   */
  async setWaitlistBuffer(
    id: string,
    percent: number | null,
    caller: Caller
  ): Promise<OrganizerTrip> {
    await this.get(id, caller)
    const me = await this.prisma.tripMember.findUnique({
      where: { tripId_userId: { tripId: id, userId: caller.userId } },
      select: { role: true },
    })
    if (me?.role !== 'owner')
      throw new ForbiddenException('Only the trip’s owners can change its waitlist buffer.')
    const before = await this.prisma.trip.findUniqueOrThrow({ where: { id } })
    const options = { ...((before.options ?? {}) as object), waitlistBufferPercent: percent }
    const row = await this.prisma.trip.update({
      where: { id },
      data: { options: options as Prisma.InputJsonValue },
      include: withGuests,
    })
    await recordChange(this.prisma, id, caller, () => {
      const fields = tripChanges(before, row)
      return fields.length ? { what: 'trip', fields } : null
    })
    return withPhotoLinks(toOrganizerTrip(row, await this.waitlistBufferPercent()))
  }

  /**
   * The trip's link preview picture for a save (trip-preview.ts): the one it has while what it shows is unchanged,
   * else a new one drawn and stored now. Null when photo storage is off or drawing fails, so the trip page's preview
   * falls back to the cover photo rather than showing an old name or dates; a save never fails over it.
   */
  private async preview(trip: PreviewFacts, current: string | null): Promise<string | null> {
    if (previewIsCurrent(current, trip)) return current
    const bucket = photoBucket()
    if (!bucket) return null
    try {
      const url = trip.photos[0]?.url
      let cover: string | null = null
      if (url && (isPhotoRef(url) || /^https:\/\//.test(url))) {
        const res = await fetch(await photoUrl(url), { signal: AbortSignal.timeout(5000) })
        if (res.ok)
          cover = photoData(
            Buffer.from(await res.arrayBuffer()),
            res.headers.get('content-type') ?? ''
          )
      }
      return await bucket.put(previewName(trip), await drawPreview(trip, cover), 'image/jpeg')
    } catch (err) {
      this.logger.error(`A trip's link preview picture could not be drawn: ${err}`)
      return null
    }
  }

  /** Erases a link preview picture a save replaced. Logged, never thrown. */
  private async removePreview(ref: string): Promise<void> {
    const bucket = photoBucket()
    if (!bucket || !isPhotoRef(ref)) return
    await bucket
      .remove(ref)
      .catch((err) => this.logger.error(`An old link preview picture stayed: ${ref}: ${err}`))
  }

  /** The seed's demo trips, for the homepage. Real organizers' trips are never listed publicly. */
  async listSamples(): Promise<TripSummary[]> {
    const rows = await this.prisma.trip.findMany({
      where: { isSample: true, published: true },
      orderBy: { createdAt: 'asc' },
    })
    return Promise.all(rows.map((r) => withCoverLink(toTripSummary(r))))
  }

  /** Only published trips are visible to guests; a draft reads as not found. Runs as a public page. */
  async getPublic(slug: string): Promise<PublicTrip> {
    const row = await this.prisma.trip.findUnique({
      where: { slug },
      include: { rooms: { orderBy: { position: 'asc' } } },
    })
    if (!row || !row.published) throw new NotFoundException('Trip not found')
    // Never the guest rows themselves: the database hands a public page only what it may show of them.
    const guests = await this.prisma.$queryRaw<PublicGuestRow[]>(
      Prisma.sql`SELECT * FROM "public_trip_guests"(${row.id})`
    )
    const taken = await this.prisma.$queryRaw<{ roomId: string; taken: number }[]>(
      Prisma.sql`SELECT * FROM "public_room_taken"(${row.id})`
    )
    const [{ spots, waitlisting }] = await this.prisma.$queryRaw<
      { spots: number; waitlisting: boolean }[]
    >(
      Prisma.sql`SELECT "public_spots_taken"(${row.id}) AS spots, "public_trip_waitlisting"(${row.id}) AS waitlisting`
    )
    // The answers for everyone, never who asked (issue #13).
    const faq = await this.prisma.tripQuestion.findMany({
      where: { tripId: row.id, status: 'public' },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, question: true, answer: true },
    })
    // The floor plan the organizer shared, with nobody on it (owner's decision, 2026-11-28).
    const [plan] = await this.prisma.$queryRaw<
      { shared: Omit<SharedPlanCopy, 'spots'>; sharedAt: Date }[]
    >(Prisma.sql`SELECT * FROM "public_room_plan"(${row.id})`)
    // Who the open gift links are for, only when the organizer shows names (owner's decision, 2026-11-29).
    const gifts = await this.prisma.$queryRaw<{ name: string }[]>(
      Prisma.sql`SELECT * FROM "public_gift_names"(${row.id})`
    )
    // Add-ons (issue #14) reach guests only while the trip has the paid feature: how many took each, never who.
    const addOnTaken =
      addOnsOf(row).length > 0 && (await this.memberships?.tripHas(row.id, 'add_ons'))
        ? new Map(
            (
              await this.prisma.$queryRaw<{ addOnId: string; taken: number }[]>(
                Prisma.sql`SELECT * FROM "public_add_ons_taken"(${row.id})`
              )
            ).map((t) => [t.addOnId, t.taken])
          )
        : undefined
    const trip = await withPhotoLinks(
      toPublicTrip({
        ...row,
        guests,
        faq,
        floorPlan: plan ? publicPlan(plan.shared, plan.sharedAt) : null,
        roomTaken: new Map(taken.map((t) => [t.roomId, t.taken])),
        spotsTaken: spots,
        waitlisting,
        giftNames: gifts.map((g) => g.name),
        addOnTaken,
      })
    )
    return { ...trip, previewImage: trip.previewImage && (await photoUrl(trip.previewImage)) }
  }

  /** Accepted guests' names in each room of a published trip, for the signed-in join page's room picker. */
  async roomGuests(tripId: string): Promise<{ roomId: string; names: string[] }[]> {
    const rows = await this.prisma.$queryRaw<
      { roomId: string; firstName: string; lastName: string }[]
    >(Prisma.sql`SELECT * FROM "public_room_guests"(${tripId})`)
    const byRoom = new Map<string, string[]>()
    for (const r of rows)
      byRoom.set(r.roomId, [...(byRoom.get(r.roomId) ?? []), shortName(r.firstName, r.lastName)])
    return [...byRoom].map(([roomId, names]) => ({ roomId, names }))
  }

  async getRooms(id: string, caller: Caller, admin = false): Promise<TripRoom[]> {
    await this.get(id, caller, admin)
    const rows = await this.prisma.room.findMany({
      where: { tripId: id },
      orderBy: { position: 'asc' },
    })
    return rows.map(
      ({ id, name, beds, capacity, bedTypes, minPeople, priceCents, wholeRoomExtraCents }) => ({
        id,
        name,
        beds,
        capacity,
        bedTypes: bedTypes as BedType[],
        minPeople,
        priceCents,
        wholeRoomExtraCents,
      })
    )
  }

  /**
   * Saves the trip's rooms in this order: rooms with an id are updated in place (so guests' choices stay), new
   * ones are added, and rooms left out are removed (their guests keep their sign-up, with no room).
   */
  async setRooms(id: string, rooms: TripRoom[], caller: Caller): Promise<TripRoom[]> {
    const trip = await this.get(id, caller)
    if (
      roomsPricedApart(rooms, trip.costPerPersonCents) &&
      !(trip.options.roomChoice && trip.options.roomRequired)
    )
      throw new BadRequestException(ROOMS_PRICED_APART)
    const existing = new Set(
      (await this.prisma.room.findMany({ where: { tripId: id }, select: { id: true } })).map(
        (r) => r.id
      )
    )
    const kept = rooms.filter((r) => r.id && existing.has(r.id)).map((r) => r.id as string)
    const before = await this.prisma.room.findMany({
      where: { tripId: id },
      orderBy: { position: 'asc' },
    })
    await this.prisma.$transaction([
      this.prisma.room.deleteMany({ where: { tripId: id, id: { notIn: kept } } }),
      ...rooms.map(({ id: roomId, ...room }, position) =>
        roomId && existing.has(roomId)
          ? this.prisma.room.update({ where: { id: roomId }, data: { ...room, position } })
          : this.prisma.room.create({ data: { ...room, position, tripId: id } })
      ),
    ])
    const after = await this.getRooms(id, caller)
    await recordChange(this.prisma, id, caller, () =>
      roomChanges(before, after as RoomState[], trip.costPerPersonCents)
    )
    return after
  }

  /** The agreement as guests of this trip would sign it today, for the organizer's preview. */
  async agreement(id: string, caller: Caller, admin = false): Promise<AgreementPreview> {
    const trip = await this.get(id, caller, admin)
    return agreementPreview({
      ...trip,
      paymentPlan: paymentPlan(
        trip.costPerPersonCents,
        trip.installmentCount,
        trip.firstPaymentCents,
        trip.paymentDueDates,
        trip.paymentShares
      ),
      organizers: await this.organizerContacts(id),
    })
  }

  /**
   * Who the trip agreement is with: the trip's first owner, by the name and email they signed in with. Trusted work,
   * because a guest about to sign may not read the trip's members. Null for a trip with no owner (the sample trips).
   */
  async organizerContact(tripId: string): Promise<{ name: string; email: string } | null> {
    const owner = await runAsSystem(() =>
      this.prisma.tripMember.findFirst({
        where: { tripId, role: 'owner' },
        orderBy: { createdAt: 'asc' },
        select: { userId: true },
      })
    )
    return owner ? this.clerk.contact(owner.userId) : null
  }

  /** Whether someone still runs the trip (owner or organizer). Trusted work: a guest may not read its members. */
  async runsTrip(tripId: string, userId: string): Promise<boolean> {
    const member = await runAsSystem(() =>
      this.prisma.tripMember.findUnique({
        where: { tripId_userId: { tripId, userId } },
        select: { userId: true },
      })
    )
    return member !== null
  }

  /**
   * Everyone who runs the trip, owners and organizers, by the name and email they signed in with: who a guest's
   * question goes to (issue #13). Trusted work, because the asker may not read the trip's members.
   */
  async organizerContacts(tripId: string): Promise<{ name: string; email: string }[]> {
    const members = await runAsSystem(() =>
      this.prisma.tripMember.findMany({
        where: { tripId },
        orderBy: { createdAt: 'asc' },
        select: { userId: true },
      })
    )
    const people = await this.clerk.people(members.map((m) => m.userId))
    return members.flatMap((m) => people.get(m.userId) ?? []).filter((p) => p.email)
  }

  /**
   * When someone claims a gifted spot (issue #124), the giver and the trip's owners hear about it by email. Trusted
   * work, because the guest who claimed it may not read the gift or the trip's members.
   */
  async sendGiftClaimed(token: string, guestName: string, tripName: string, web: string) {
    const found = await runAsSystem(async () => {
      const gift = await this.prisma.guestInvite.findUnique({
        where: { token },
        select: { tripId: true, giverName: true, createdByUserId: true },
      })
      if (!gift) return null
      const owners = await this.prisma.tripMember.findMany({
        where: { tripId: gift.tripId, role: 'owner' },
        select: { userId: true },
      })
      return { gift, ids: [...new Set([gift.createdByUserId, ...owners.map((o) => o.userId)])] }
    })
    if (!found) return
    const people = await this.clerk.people(found.ids)
    const sent = new Set<string>()
    for (const id of found.ids) {
      const p = people.get(id)
      const to = p?.email.trim().toLowerCase()
      if (!p || !to || sent.has(to)) continue
      sent.add(to)
      await this.emails.sendGiftClaimed(
        {
          firstName: p.name.split(' ')[0] || 'there',
          guestName,
          giverName: found.gift.giverName,
          tripName,
          link: `${web}/organize/${found.gift.tripId}/control`,
        },
        to,
        found.gift.tripId
      )
    }
  }

  /**
   * To the trip's owners when a guest adds an add-on after signing (issue #14; owner's decision, 2026-12-18), so they
   * know what their guest now owes them. Each owner once, by the email they sign in with.
   */
  async sendAddOnPicked(
    tripId: string,
    addOn: { guestName: string; name: string; price: string; tripName: string },
    web: string
  ) {
    const owners = await runAsSystem(() =>
      this.prisma.tripMember.findMany({
        where: { tripId, role: 'owner' },
        select: { userId: true },
      })
    )
    const people = await this.clerk.people(owners.map((o) => o.userId))
    const sent = new Set<string>()
    for (const { userId } of owners) {
      const p = people.get(userId)
      const to = p?.email.trim().toLowerCase()
      if (!p || !to || sent.has(to)) continue
      sent.add(to)
      await this.emails.sendAddOnPicked(
        {
          ...addOn,
          firstName: p.name.split(' ')[0] || 'there',
          link: `${web}/organize/${tripId}/control`,
        },
        to,
        tripId
      )
    }
  }

  /** The agreement one guest signed, exactly as they saw it, with when and from where. */
  async guestAgreement(
    id: string,
    guestId: string,
    caller: Caller,
    admin = false
  ): Promise<SignedAgreement> {
    await this.get(id, caller, admin)
    const sig = await this.prisma.agreementSignature.findFirst({ where: { guestId, tripId: id } })
    if (!sig) throw new NotFoundException('This guest has not signed the agreement')
    return toSignedAgreement(sig)
  }

  /** Everything that happened to one guest, oldest first, with room ids turned into names. */
  async guestHistory(
    id: string,
    guestId: string,
    caller: Caller,
    admin = false
  ): Promise<GuestEvent[]> {
    const trip = await this.get(id, caller, admin)
    if (!trip.guests.some((g) => g.id === guestId)) throw new NotFoundException('Guest not found')
    return (await this.events(id, guestId)).map((e) => e.event)
  }

  /**
   * A guest's history lines (or every guest's on the trip), oldest first, with room ids turned into names. Adjustment
   * lines carry their reason and the organizer who made them, by name from sign-in (issue #17).
   */
  private async events(tripId: string, guestId?: string) {
    const [events, rooms, adjustments] = await Promise.all([
      this.prisma.guestEvent.findMany({
        where: { tripId, ...(guestId ? { guestId } : {}) },
        orderBy: [{ at: 'asc' }, { n: 'asc' }],
      }),
      this.prisma.room.findMany({ where: { tripId }, select: { id: true, name: true } }),
      this.prisma.balanceAdjustment.findMany({
        where: { tripId, ...(guestId ? { guestId } : {}) },
        select: { id: true, reason: true, addOnId: true },
      }),
    ])
    const roomName = (roomId: string | null) => rooms.find((r) => r.id === roomId)?.name ?? null
    const people = await this.clerk.names([
      ...new Set(events.flatMap((e) => (e.adjustmentId && e.actorUserId ? [e.actorUserId] : []))),
    ])
    // Joining and signing happen in one step; at the same moment, they come first.
    const rank = (kind: string) => (kind === 'joined' ? 0 : kind === 'signed' ? 1 : 2)
    events.sort((a, b) => a.at.getTime() - b.at.getTime() || rank(a.kind) - rank(b.kind))
    return events.map((e) => ({
      guestId: e.guestId,
      event: {
        at: e.at.toISOString(),
        kind: e.kind as GuestEvent['kind'],
        actor: e.actor as GuestEvent['actor'],
        fromRoom: roomName(e.fromRoomId),
        toRoom: roomName(e.toRoomId),
        fields: (e.fields ? e.fields.split(',') : []) as GuestEvent['fields'],
        amount: e.amount,
        reason: adjustments.find((a) => a.id === e.adjustmentId)?.reason ?? null,
        byName: e.adjustmentId && e.actorUserId ? (people.get(e.actorUserId) ?? null) : null,
        addOn: Boolean(e.adjustmentId && adjustments.find((a) => a.id === e.adjustmentId)?.addOnId),
      } satisfies GuestEvent,
    }))
  }

  /**
   * The trip log, newest first: joins refused because the email is already on the trip (who tried, from where), what
   * organizers changed, changes to the trip's people, and every guest's history.
   */
  async log(id: string, caller: Caller, admin = false): Promise<TripLogEntry[]> {
    const trip = await this.get(id, caller, admin)
    const [refused, access, events, questions, changeRequests] = await Promise.all([
      this.prisma.tripLog.findMany({ where: { tripId: id } }),
      this.prisma.accessLog.findMany({ where: { tripId: id } }),
      this.events(id),
      this.prisma.tripQuestion.findMany({ where: { tripId: id } }),
      this.prisma.tripChangeRequest.findMany({ where: { tripId: id } }),
    ])
    const changes = refused.filter((r) => r.kind === 'change')
    // Who changed the trip's people, and whom, and who changed the trip, by name from sign-in.
    const people = await this.clerk.names([
      ...new Set([
        ...access.flatMap((a) => [a.actorUserId, a.subjectUserId]),
        ...changes.flatMap((c) => (c.actorUserId ? [c.actorUserId] : [])),
      ]),
    ])
    const person = (userId: string) => people.get(userId) ?? 'Someone'
    const name = (guestId: string) => {
      const g = trip.guests.find((x) => x.id === guestId)
      return g ? `${g.firstName} ${g.lastName}` : 'A guest'
    }
    const entries: TripLogEntry[] = [
      ...refused
        .filter((r) => r.kind === 'email_refused')
        .map((r) => ({
          kind: 'email_refused' as const,
          at: r.at.toISOString(),
          name: r.name,
          email: r.email,
          phone: r.phone,
          ipAddress: r.ipAddress,
          userAgent: r.userAgent,
          blocked: r.blocked,
        })),
      ...changes.map((c) => ({
        kind: 'change' as const,
        at: c.at.toISOString(),
        byAdmin: c.byAdmin,
        // The admin's name stays off organizers' screens (and out of what the browser gets).
        actorName: c.byAdmin ? 'An admin' : c.actorUserId ? person(c.actorUserId) : 'Someone',
        change: c.details as unknown as TripChange,
      })),
      ...access.map((a) => ({
        kind: 'people' as const,
        at: a.at.toISOString(),
        action: a.action as Extract<TripLogEntry, { kind: 'people' }>['action'],
        byAdmin: a.byAdmin,
        actorName: person(a.actorUserId),
        subjectName: person(a.subjectUserId),
        self: a.actorUserId === a.subjectUserId,
        role: a.role as TripRole | null,
        oldRole: a.oldRole as TripRole | null,
      })),
      ...events.map((e) => ({
        kind: 'guest' as const,
        at: e.event.at,
        guestId: e.guestId,
        guestName: name(e.guestId),
        event: e.event,
      })),
      // Questions (issue #13): when each was asked and answered, or added by an organizer.
      ...questions.flatMap((q) => {
        const base = {
          kind: 'question' as const,
          askerName: q.askerUserId ? q.askerName || 'Someone' : null,
          question: q.question,
          status: q.status as QuestionStatus,
        }
        const answered = q.answeredAt && {
          ...base,
          at: q.answeredAt.toISOString(),
          action: q.askerUserId ? ('answered' as const) : ('added' as const),
          name: q.answeredByName || 'An organizer',
        }
        if (!q.askerUserId) return answered ? [answered] : []
        const asked = {
          ...base,
          at: q.createdAt.toISOString(),
          action: 'asked' as const,
          name: q.askerName || 'Someone',
        }
        return answered ? [asked, answered] : [asked]
      }),
    ]
    // Trip change requests (issue #82): when each was asked, and closed. Never the notes.
    for (const r of changeRequests) {
      const base = {
        kind: 'change_request' as const,
        guestName: name(r.guestId),
        request: r.request,
      }
      entries.push({
        ...base,
        at: r.createdAt.toISOString(),
        action: 'asked',
        name: r.requesterName,
      })
      if (r.closedAt)
        entries.push({
          ...base,
          at: r.closedAt.toISOString(),
          action: r.status === 'declined' ? 'declined' : 'done',
          name: r.closedByName || 'An organizer',
        })
    }
    // Newest first; within one moment, the order things happened in reverse.
    return entries
      .map((e, i) => ({ e, i }))
      .sort((a, b) => b.e.at.localeCompare(a.e.at) || b.i - a.i)
      .map((x) => x.e)
  }

  /**
   * The organizer's changes to a guest from Trip Control. A guest takes a spot only once they've signed. On an
   * accept-first trip the organizer accepts them before they pay; on the other two the organizer must first confirm
   * their payment arrived, and on a first come, first served trip that confirmation accepts them while spots are
   * left. Turning down a guest whose payment arrived needs the organizer to say the refund went out (owner's
   * decision, 2026-10-21): Travel HQ records it and moves no money.
   */
  async updateGuest(
    id: string,
    guestId: string,
    update: GuestUpdate,
    caller: Caller
  ): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const guest = trip.guests.find((g) => g.id === guestId)
    if (!guest) throw new NotFoundException('Guest not found')
    if (update.roomId) {
      const room = await this.prisma.room.findFirst({ where: { id: update.roomId, tripId: id } })
      if (!room) throw new BadRequestException('That room is not on this trip')
    }
    // Without payments (issue #153) nobody pays first: the organizer accepts whoever waits.
    const payFirst = trip.joinMode !== 'accept_first' && trip.collectsPayments
    // Money that arrived and wasn't sent back.
    const paid = guest.payments.some((p) => p.status === 'confirmed')
    const status = update.status ?? guest.status
    // Offering a waitlisted guest the spot that opened lets them see how to pay. On an accept-first trip accepting them
    // is the offer.
    if (update.offerSpot) {
      if (!guest.waitlistedAt || guest.offeredAt || guest.status !== 'interested')
        throw new BadRequestException(`${guest.firstName} isn’t waiting on the waitlist`)
      if (trip.joinMode === 'accept_first' || !trip.collectsPayments)
        throw new BadRequestException(`Accept ${guest.firstName} to give them the spot`)
    }
    // Withdrawing an offer puts the guest back on the waitlist (owner's decision, 2026-10-27). Once they've paid or said
    // they paid, it's a refund instead: turn them down.
    if (update.withdrawOffer) {
      if (!guest.offeredAt || guest.status !== 'interested' || update.status)
        throw new BadRequestException(`${guest.firstName} has no offer to withdraw`)
      if (guest.payments.some((p) => p.status === 'reported' || p.status === 'confirmed'))
        throw new BadRequestException(
          `${guest.firstName} already paid or says they did. Turn them down and send a refund instead.`
        )
    }
    if (update.refundSent && status !== 'declined')
      throw new BadRequestException('Tick “Refund sent” only when turning a guest down')
    // A drop-out (owner's decision, 2026-12-06): an accepted guest comes off the trip with the refund the organizer
    // sent, which the dialog works out from what they paid and the refund terms they signed and the organizer can change.
    // Their payments stay confirmed; the refund is one amount, never more than arrived. Again on a guest who already
    // dropped out, it changes the refund (sent once their spot was filled).
    const dropOut = update.dropOut
    if (dropOut) {
      if (update.status || update.refundSent !== undefined)
        throw new BadRequestException('A drop-out is its own step')
      if (guest.status !== 'approved' && !guest.droppedOutAt)
        throw new BadRequestException(`Only an accepted guest can drop out`)
      if (guest.payments.some((p) => p.status === 'reported'))
        throw new BadRequestException(
          `${guest.firstName} says they sent a payment. Confirm it or mark it not received first.`
        )
      const arrived = guest.payments
        .filter((p) => p.status === 'confirmed')
        .reduce((n, p) => n + (p.receivedPaymentAmount ?? 0), 0)
      if (dropOut.refundCents > arrived)
        throw new BadRequestException(
          `The refund can’t be more than ${guest.firstName} paid (${money(arrived)})`
        )
    }
    // Leaving the turned-down list (put back, or Undo on a drop-out) clears the drop-out.
    const backFromDropOut = Boolean(guest.droppedOutAt) && status !== 'declined'
    // Who looks after the guest (issue #11): another guest on the trip with an account of their own, or the guest
    // themselves, which needs an account of their own too.
    let managedByUserId: string | null | undefined
    if (update.managedBy !== undefined) {
      if (update.managedBy === guestId)
        throw new BadRequestException(`Pick someone other than ${guest.firstName}`)
      const by = update.managedBy
        ? await this.prisma.guest.findFirst({
            where: { id: update.managedBy, tripId: id },
            select: { userId: true },
          })
        : null
      if (update.managedBy && !by?.userId)
        throw new BadRequestException('Pick a guest who signed in to join')
      // Handing a guest to someone else makes them able to sign for them: only once the guest has signed.
      if (update.managedBy && !guest.signedAt)
        throw new BadRequestException(
          `${guest.firstName} hasn’t signed the trip agreement, so nobody else can handle it`
        )
      if (!update.managedBy && !guest.hasAccount)
        throw new BadRequestException(
          `${guest.firstName} hasn’t signed in yet, so someone has to look after them`
        )
      // One email per trip holds for guests who look after themselves.
      if (
        !update.managedBy &&
        trip.guests.some(
          (x) =>
            x.id !== guestId && !x.managedBy && x.email.toLowerCase() === guest.email.toLowerCase()
        )
      )
        throw new ConflictException(
          `${guest.firstName} shares an email with another guest. Change one of them first.`
        )
      managedByUserId = by?.userId ?? null
    }
    // A corrected address after emails bounced (owner's decision, 2026-10-29): still one email per trip for guests who
    // look after themselves. A new address, or the organizer saying they've seen a spam complaint, clears the problem.
    if (
      update.email &&
      !guest.managedBy &&
      trip.guests.some(
        (x) => x.id !== guestId && !x.managedBy && x.email.toLowerCase() === update.email
      )
    )
      throw new ConflictException('Another guest on this trip already uses that email.')
    const emailFix =
      update.email !== undefined || update.emailProblemSeen
        ? {
            ...(update.email === undefined ? {} : { email: update.email }),
            emailProblem: null,
            emailProblemAt: null,
          }
        : {}
    // A guest turned down and refunded who is put back starts paying again: the money they sent went back to them.
    const restart = guest.status === 'declined' && status === 'interested' && guest.refundSentAt
    if (status === 'approved' && guest.status !== 'approved') {
      if (guest.refundSentAt)
        throw new BadRequestException(
          `${guest.firstName}’s payment was refunded. Put them back to waiting so they can pay again.`
        )
      // An organizer going on their own trip signs no agreement (issue #53).
      if (!guest.signedAt && !guest.organizer)
        throw new BadRequestException(`${guest.firstName} hasn’t signed the trip agreement yet`)
      // Accepting a guest holds their spot even when their payments don't cover the first one yet (owner's decision,
      // 2026-10-24); on the pay-first trips some payment must have arrived.
      if (payFirst && !paid)
        throw new BadRequestException(`Confirm a payment from ${guest.firstName} first`)
      if (spotsLeft(trip, guestId) <= 0) throw new ConflictException('Every spot is taken')
      const ahead = aheadOf(trip, guestId)
      if (ahead)
        throw new ConflictException(
          `${ahead.firstName}’s payment was confirmed first, so the next spot is theirs.`
        )
    }
    const refundSent = update.refundSent ?? Boolean(guest.refundSentAt)
    if (status === 'declined' && guest.status !== 'declined' && paid && !refundSent)
      throw new BadRequestException(
        `${guest.firstName} paid. Send their refund and tick “Refund sent” to turn them down.`
      )
    // The refund's time, kept on the payments it sends back.
    const refundAt = guest.refundSentAt ? new Date(guest.refundSentAt) : new Date()
    await roomFull(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.guest.update({
          where: { id: guestId },
          data: {
            status: dropOut ? 'declined' : status,
            ...(dropOut
              ? {
                  roomId: null,
                  droppedOutAt: guest.droppedOutAt ? new Date(guest.droppedOutAt) : new Date(),
                  dropOutRefundCents: dropOut.refundCents,
                }
              : {}),
            ...(backFromDropOut ? { droppedOutAt: null, dropOutRefundCents: null } : {}),
            ...emailFix,
            // A guest turned down gives up the room they asked for.
            ...(status === 'declined'
              ? { roomId: null }
              : update.roomId === undefined
                ? {}
                : { roomId: update.roomId }),
            ...(update.refundSent === undefined
              ? {}
              : {
                  refundSentAt: update.refundSent ? refundAt : null,
                }),
            ...(restart ? { refundSentAt: null } : {}),
            ...(update.offerSpot ? { offeredAt: new Date() } : {}),
            ...(update.withdrawOffer ? { offeredAt: null } : {}),
            ...(managedByUserId === undefined ? {} : { managedByUserId }),
          },
        })
        // The refund sends back what arrived, so those payments stop counting; undoing it counts them again. A guest
        // put back keeps them refunded and pays again.
        if (update.refundSent === true && !guest.refundSentAt)
          await tx.payment.updateMany({
            where: { guestId, status: 'confirmed' },
            data: { status: 'refunded', refundedAt: refundAt },
          })
        if (update.refundSent === false && guest.refundSentAt)
          // Only the payments this refund covered: money refunded in an earlier round stays refunded.
          await tx.payment.updateMany({
            where: { guestId, status: 'refunded', refundedAt: new Date(guest.refundSentAt) },
            data: { status: 'confirmed', refundedAt: null },
          })
      })
    )
    // Texts are mocked until SMS is built (issue #33); the emails below go.
    if (update.offerSpot)
      await sendText(
        guest.phone,
        `A spot opened on ${trip.name}. Pay ${trip.organizerName} to take it: ` +
          `${(process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',')[0].trim()}/t/${trip.slug}/join`
      )
    if (update.withdrawOffer)
      await sendText(
        guest.phone,
        `The spot ${trip.organizerName} offered you on ${trip.name} is no longer available. You're still on the waitlist.`
      )
    const after = await this.get(id, caller)
    // The guest hears of each step by email (issues #12 and #46), worded by the admin on the Emails page: accepted (on an
    // accept-first trip with how to pay, on the others to say their payment holds the spot), offered a spot that
    // opened, or the offer taken back.
    if (status === 'approved' && guest.status !== 'approved')
      await this.sendGuestEmail('accepted', after, guestId)
    if (update.offerSpot) await this.sendGuestEmail('spot_offered', after, guestId)
    if (update.withdrawOffer) await this.sendGuestEmail('offer_withdrawn', after, guestId)
    // The guest hears what the organizer saw: what they paid, what was kept and what was sent back; a gifted spot says
    // nothing about money (they never see payment details). Again when the refund changes.
    if (dropOut && dropOut.refundCents !== guest.dropOutRefundCents) {
      const paidCents = guest.payments
        .filter((p) => p.status === 'confirmed')
        .reduce((n, p) => n + (p.receivedPaymentAmount ?? 0), 0)
      await this.sendGuestEmail(
        'dropped_out',
        after,
        guestId,
        {},
        {
          dropOut: {
            paid: money(paidCents),
            refund: money(dropOut.refundCents),
            kept: money(paidCents - dropOut.refundCents),
            gifted: (guest.terms?.giftCents ?? 0) > 0,
          },
        }
      )
    }
    return after
  }

  /**
   * An organizer of the trip going on it too (issue #53): accepted at once, taking a spot (the database refuses when
   * every spot is taken), with no trip agreement, since they accepted the Organizer Terms. Their place on the trip as
   * a guest, if they had one, becomes this one. No email: they did it themselves. They pick a room as a guest does, or
   * later from their trip page (owner's decision, 2026-11-28); a full room is refused by the database.
   */
  async goingToo(
    id: string,
    input: { name: string; phone: string; email: string; roomId?: string | null },
    caller: Caller
  ): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const mine = trip.guests.find((g) => g.id === trip.myGuestId)
    if (mine?.status === 'approved') throw new ConflictException('You’re already on this trip')
    if (
      input.roomId &&
      !(await this.prisma.room.findFirst({ where: { id: input.roomId, tripId: id } }))
    )
      throw new BadRequestException('That room is not on this trip')
    const [firstName, lastName] = splitName(input.name)
    const data = {
      firstName,
      lastName,
      email: input.email,
      phone: input.phone,
      status: 'approved',
      roomId: input.roomId ?? mine?.roomId ?? null,
      wholeRoomId: null,
      organizerGoingAt: new Date(),
      waitlistedAt: null,
      offeredAt: null,
    }
    await roomFull(() =>
      mine
        ? this.prisma.guest.update({ where: { id: mine.id }, data })
        : this.prisma.guest.create({ data: { ...data, tripId: id, userId: caller.userId } })
    )
    return this.get(id, caller)
  }

  /**
   * An organizer who said "I'm going too" not going after all: their spot opens. With nothing logged on it the place
   * goes; with payments or charges it stays, turned down, so the history keeps them.
   */
  async notGoing(id: string, caller: Caller): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const mine = trip.guests.find((g) => g.id === trip.myGuestId)
    if (!mine?.organizer || mine.status !== 'approved')
      throw new BadRequestException('You’re not going on this trip as an organizer')
    if (mine.payments.length === 0 && mine.adjustments.length === 0)
      await this.prisma.guest.delete({ where: { id: mine.id } })
    else
      await this.prisma.guest.update({
        where: { id: mine.id },
        data: { status: 'declined', roomId: null },
      })
    return this.get(id, caller)
  }

  /**
   * Removing a guest added by mistake (issue #131; owner's decisions, 2026-11-28): only while no payment was ever
   * recorded for them (said they sent, confirmed, not received or refunded), because removing them deletes their payment
   * log too; otherwise the organizer turns them down. They go completely, with their signature (they were emailed a
   * copy when they signed), history and room choice, so their account can join again. A gift they claimed is open
   * again for its link, and they're emailed that they were removed. An organizer going on the trip gives the spot back
   * with "Not going" instead.
   */
  async removeGuest(id: string, guestId: string, caller: Caller): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const guest = trip.guests.find((g) => g.id === guestId)
    if (!guest) throw new NotFoundException('Guest not found')
    if (guest.organizer)
      throw new BadRequestException(
        `${guest.firstName} helps run this trip. They give their spot back with “Not going”.`
      )
    if (guest.payments.length > 0)
      throw new BadRequestException(
        `${guest.firstName} has payments recorded, so they can’t be removed. Turn them down instead.`
      )
    // Nobody may un-claim a gift as themselves (gift_only_cancelled, migration 20261128020000_gifts), so this is trusted
    // work, once get() above found the caller among the trip's members. One step: the gift opens and the guest goes.
    const { count: giftsReopened } = await runAsSystem(() =>
      this.prisma.$transaction(async (tx) => {
        const opened = await tx.guestInvite.updateMany({
          where: { tripId: id, guestId },
          data: { guestId: null, claimedAt: null },
        })
        await tx.guest.deleteMany({ where: { id: guestId, tripId: id } })
        return opened
      })
    )
    // Their own history went with them, so the trip log keeps who removed them and when, as the caller.
    await recordChange(this.prisma, id, caller, {
      what: 'guest_removed',
      name: `${guest.firstName} ${guest.lastName}`.trim(),
      giftReopened: giftsReopened > 0,
    })
    // Built from the trip as it was, since the guest is gone now.
    await this.sendGuestEmail('guest_removed', trip, guestId)
    return this.get(id, caller)
  }

  /** An email to a guest about a step on their trip, built from Trip Control's data as their join page would show it. */
  private async sendGuestEmail(
    kind: string,
    trip: OrganizerTrip,
    guestId: string,
    extra: { giftFrom?: string } = {},
    context?: Pick<EmailContext, 'dropOut'>
  ): Promise<void> {
    const me = trip.guests.find((g) => g.id === guestId)
    if (!me) return
    const room = me.roomId
      ? await this.prisma.room.findFirst({
          where: { id: me.roomId },
          select: { id: true, name: true },
        })
      : null
    await this.emails.sendToGuest(
      kind,
      { trip: { ...trip, rooms: room ? [room] : [] }, me },
      {
        email: me.email,
        phone: me.phone,
        paymentMethods: trip.paymentMethods,
        paymentInstructions: trip.paymentInstructions,
        receiptsEmail: forwardTo(trip.receipts.address),
        replyTo: (await this.organizerContact(trip.id))?.email || undefined,
        ...extra,
      },
      (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',')[0].trim(),
      ...(context ? [context] : [])
    )
  }

  /**
   * The organizer decides a reported payment: it arrived (what the guest said they sent, unless they say otherwise), it
   * didn't, or undo that. On a first come trip a payment that pays the spot takes the next one. One transfer for several
   * travelers is decided as one (owner's decision, 2026-10-28), with what arrived for each when it differs.
   */
  async decidePayment(
    id: string,
    paymentId: string,
    decision: PaymentDecision,
    caller: Caller
  ): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const all = trip.guests.flatMap((guest) =>
      guest.payments.map((payment) => ({ guest, payment }))
    )
    const hit = all.find((x) => x.payment.id === paymentId)
    if (!hit) throw new NotFoundException('Payment not found')
    const transfer = hit.payment.transferId
    const group = transfer ? all.filter((x) => x.payment.transferId === transfer) : [hit]
    const confirmed = decision.status === 'confirmed'
    if (decision.shares) {
      const ids = new Set(decision.shares.map((x) => x.paymentId))
      if (ids.size !== group.length || group.some((x) => !ids.has(x.payment.id)))
        throw new BadRequestException('Say what arrived for each person this payment was for')
    }
    if (group.length > 1 && decision.receivedPaymentAmount !== undefined)
      throw new BadRequestException('Say what arrived for each person this payment was for')
    const receivedFor = (p: Payment) =>
      confirmed
        ? (decision.shares?.find((x) => x.paymentId === p.id)?.receivedPaymentAmount ??
          decision.receivedPaymentAmount ??
          p.guestPaymentAmount)
        : null
    const note = decision.status === 'not_received' ? (decision.note ?? '') : ''
    // The same decision again changes nothing, except correcting what arrived on a confirmed payment, or why one
    // didn't arrive.
    const changes = group.filter(
      ({ payment }) =>
        !(
          decision.status === payment.status &&
          !(confirmed && receivedFor(payment) !== payment.receivedPaymentAmount) &&
          !(decision.status === 'not_received' && note !== payment.decisionNote)
        )
    )
    if (changes.length === 0) return trip
    for (const { guest, payment } of changes) {
      if (payment.status === 'refunded') throw new BadRequestException('That payment was refunded')
      // A turned-down guest's money is refunded, not confirmed: put them back first.
      if (confirmed && payment.status !== 'confirmed' && guest.status === 'declined')
        throw new BadRequestException(
          `${guest.firstName} was turned down. Put them back to waiting before confirming their payment.`
        )
      // A payment the organizer logged was never the guest's word: it can be removed, not put back to waiting.
      if (decision.status === 'reported' && payment.loggedBy === 'organizer')
        throw new BadRequestException('Remove a payment you logged instead of undoing it')
      // Where the payment earned the spot, taking it back needs the spot given back first.
      if (
        payment.status === 'confirmed' &&
        !confirmed &&
        trip.joinMode !== 'accept_first' &&
        guest.status === 'approved' &&
        guest.payments.filter((p) => p.status === 'confirmed').length === 1
      )
        throw new BadRequestException(
          `${guest.firstName} has a spot. Put them back to waiting before undoing their payment.`
        )
    }
    // A guest's word marked not received tells them by email a minute from now (PaymentNoticesService), so an Undo
    // in that minute sends nothing; any other decision calls off one still waiting (owner's decisions, 2026-11-05).
    // Only a fresh "not received" waits: correcting why after it went doesn't email again.
    const notifyAt = new Date(Date.now() + NOT_RECEIVED_EMAIL_DELAY_MS)
    await this.prisma.$transaction(async (tx) => {
      for (const { payment } of changes)
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: decision.status,
            receivedPaymentAmount: receivedFor(payment),
            decidedAt: decision.status === 'reported' ? null : new Date(),
            decidedByUserId: decision.status === 'reported' ? null : caller.userId,
            decisionNote: note,
            ...(decision.status !== 'not_received'
              ? { notifyGuestAt: null }
              : payment.status !== 'not_received' && payment.loggedBy !== 'organizer'
                ? { notifyGuestAt: notifyAt }
                : {}),
          },
        })
    })
    if (confirmed) for (const { guest } of changes) await this.firstComeAccept(id, guest.id, caller)
    return this.get(id, caller)
  }

  /**
   * The organizer logs a payment handed over in person (or any they saw arrive): confirmed as it is logged. When the
   * guest already reported that amount within three days ("I've paid"), that payment is the one confirmed, never a
   * second one (owner's decision, 2026-11-01).
   */
  async logPayment(
    id: string,
    guestId: string,
    input: PaymentLog,
    caller: Caller
  ): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    if (!trip.collectsPayments) throw new BadRequestException(NO_PAYMENTS)
    const guest = trip.guests.find((g) => g.id === guestId)
    if (!guest) throw new NotFoundException('Guest not found')
    if (guest.status === 'declined')
      throw new BadRequestException(`${guest.firstName} was turned down`)
    const now = new Date()
    const twin = reportedTwin(guest.payments, input.receivedPaymentAmount, input.sentOn)
    if (twin) {
      await this.decidePayment(
        id,
        twin,
        { status: 'confirmed', receivedPaymentAmount: input.receivedPaymentAmount },
        caller
      )
      return this.get(id, caller)
    }
    await this.prisma.payment.create({
      data: {
        tripId: id,
        guestId,
        guestPaymentAmount: input.receivedPaymentAmount,
        receivedPaymentAmount: input.receivedPaymentAmount,
        method: input.method,
        methodKind: 'other',
        sentOn: input.sentOn,
        note: input.note,
        status: 'confirmed',
        loggedBy: 'organizer',
        decidedAt: now,
        decidedByUserId: caller.userId,
      },
    })
    await this.firstComeAccept(id, guestId, caller)
    return this.get(id, caller)
  }

  /**
   * The organizer puts a credit or charge on a guest's balance, with a reason (issue #17), once they've agreed it
   * outside the app. The signed price stays as signed. A credit can't take the balance below what was paid or is
   * waiting to be confirmed, so the books never owe a guest money by accident.
   */
  async addAdjustment(
    id: string,
    guestId: string,
    input: BalanceAdjustmentInput,
    caller: Caller
  ): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const guest = trip.guests.find((g) => g.id === guestId)
    if (!guest) throw new NotFoundException('Guest not found')
    if (guest.status === 'declined')
      throw new BadRequestException(`${guest.firstName} was turned down`)
    if (!guest.terms)
      throw new BadRequestException(`${guest.firstName} hasn’t signed the trip agreement`)
    if (input.kind === 'credit') this.creditFits(guest, input.amountCents)
    // One of the trip's add-ons (issue #14): the database charges its price, under its name, while places are left.
    const addOn = input.addOnId ? trip.addOns.find((a) => a.id === input.addOnId) : null
    if (input.addOnId && !addOn) throw new NotFoundException('That add-on isn’t on this trip')
    if (addOn && !(await this.memberships?.tripHas(id, 'add_ons')))
      throw new ForbiddenException('Add-ons is a paid feature')
    await this.leftToPay(guest, () =>
      this.prisma.balanceAdjustment
        .create({
          data: { tripId: id, guestId, ...input, createdByUserId: caller.userId },
        })
        .catch((err: unknown) => {
          throw (addOn && addOnRefusal(err, addOn.name, guest.firstName)) || err
        })
    )
    // A credit can pay the spot with what already arrived.
    await this.firstComeAccept(id, guestId, caller)
    return this.get(id, caller)
  }

  /**
   * Settles what a guest's room costs beyond what they signed (issue #30): as a charge or credit for the difference,
   * or left as it is. Either way Trip Control stops asking until they move to a room priced differently again.
   */
  async settleRoomPrice(
    id: string,
    guestId: string,
    adjust: boolean,
    caller: Caller
  ): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const guest = trip.guests.find((g) => g.id === guestId)
    if (!guest) throw new NotFoundException('Guest not found')
    const diff = guest.roomPriceDiffCents
    if (diff === 0 || !guest.terms) return trip
    const room = await this.prisma.room.findFirst({ where: { id: guest.roomId ?? '', tripId: id } })
    if (!room) return trip
    const price = room.priceCents ?? trip.costPerPersonCents
    // Claim the change first, so two requests at once (a double click, two organizers) settle it only once.
    const before = await this.prisma.guest.findFirst({
      where: { id: guestId, tripId: id },
      select: { roomPriceSettledCents: true },
    })
    const claimed = await this.prisma.guest.updateMany({
      where: {
        id: guestId,
        tripId: id,
        roomPriceSettledCents: before?.roomPriceSettledCents ?? null,
      },
      data: { roomPriceSettledCents: price },
    })
    if (!claimed.count) return this.get(id, caller)
    if (adjust)
      try {
        await this.addAdjustment(
          id,
          guestId,
          {
            kind: diff > 0 ? 'charge' : 'credit',
            amountCents: Math.abs(diff),
            reason: `${room.name} costs ${money(price)} a person`,
          },
          caller
        )
      } catch (err) {
        // Not added: the change waits on Trip Control as before.
        await this.prisma.guest.updateMany({
          where: { id: guestId, tripId: id, roomPriceSettledCents: price },
          data: { roomPriceSettledCents: before?.roomPriceSettledCents ?? null },
        })
        throw err
      }
    return this.get(id, caller)
  }

  /**
   * Moves guests into rooms all at once: the room planner's Apply (issue #93). Everyone moving gives up their room
   * first, so two guests can swap. A move to a room at another price puts the difference straight onto the guest's
   * balance (owner's decision, 2026-11-20); one that can't be added (a credit bigger than they paid) is left for Trip
   * Control to ask about, as a guest's own room change is. Returns how many were emailed their new room.
   */
  async moveGuests(
    id: string,
    moves: { guestId: string; roomId: string | null }[],
    email: boolean,
    caller: Caller
  ): Promise<{ emailed: number; unsettled: string[] }> {
    if (!moves.length) return { emailed: 0, unsettled: [] }
    const ids = moves.map((m) => m.guestId)
    const targets = new Set(moves.flatMap((m) => (m.roomId ? [m.roomId] : [])))
    await roomFull(() =>
      this.prisma.$transaction(async (tx) => {
        // Only those leaving a room someone in the batch moves into give it up first, so a swap fits the room's
        // places without a "no room" step in everyone's history.
        const leaving = await tx.guest.findMany({
          where: { tripId: id, id: { in: ids }, roomId: { in: [...targets] } },
          select: { id: true },
        })
        if (leaving.length)
          await tx.guest.updateMany({
            where: { tripId: id, id: { in: leaving.map((g) => g.id) } },
            data: { roomId: null },
          })
        for (const m of moves)
          await tx.guest.updateMany({
            where: { tripId: id, id: m.guestId },
            data: { roomId: m.roomId },
          })
      })
    )
    const unsettled: string[] = []
    for (const m of moves)
      await this.settleRoomPrice(id, m.guestId, true, caller).catch((err: unknown) => {
        unsettled.push(m.guestId)
        this.logger.warn(
          `A room price change wasn't added after the room plan: ${err instanceof Error ? err.message : err}`
        )
      })
    if (!email) return { emailed: 0, unsettled }
    const trip = await this.get(id, caller)
    let emailed = 0
    for (const m of moves)
      if (m.roomId && trip.guests.find((g) => g.id === m.guestId)?.email) {
        await this.sendGuestEmail('room_assigned', trip, m.guestId)
        emailed++
      }
    return { emailed, unsettled }
  }

  /** Takes an adjustment back: it stays on record, marked removed, and no longer counts. Never edited. */
  async removeAdjustment(id: string, adjustmentId: string, caller: Caller): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const guest = trip.guests.find((g) => g.adjustments.some((a) => a.id === adjustmentId))
    const adjustment = guest?.adjustments.find((a) => a.id === adjustmentId)
    if (!guest || !adjustment) throw new NotFoundException('Adjustment not found')
    if (adjustment.removedAt) return trip
    // Taking a charge off lowers the balance the way a credit does.
    if (adjustment.kind === 'charge') this.creditFits(guest, adjustment.amountCents)
    // Removed already (two clicks, or another organizer a moment ago): nothing more to do.
    await this.leftToPay(guest, () =>
      this.prisma.balanceAdjustment.updateMany({
        where: { id: adjustmentId, removedAt: null },
        data: { removedAt: new Date(), removedByUserId: caller.userId },
      })
    )
    await this.firstComeAccept(id, guest.id, caller)
    return this.get(id, caller)
  }

  /**
   * Gives a spot as a gift (issue #124): a private link, used once, that holds a spot until it's claimed or cancelled.
   * The trip must take sign-ups and have a spot free. The gift carries the giver's first name, from sign-in.
   */
  async giveGift(id: string, input: GiftInput, caller: Caller): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    if (!trip.collectsPayments) throw new BadRequestException(NO_PAYMENTS)
    if (!trip.published) throw new BadRequestException('Publish the trip before you give a spot')
    if (trip.saveTheDate)
      throw new BadRequestException('Open sign-ups before you give a spot: this is a save the date')
    if (tripStarted(trip)) throw new BadRequestException('Sign-ups closed when the trip started')
    if (tripFull(trip)) throw new ConflictException('Every spot is taken')
    const giverName = (await this.clerk.contact(caller.userId)).name.trim().split(/\s+/)[0]
    await this.prisma.guestInvite.create({
      data: {
        tripId: id,
        token: newGiftToken(),
        ...input,
        giverName: giverName || trip.organizerName,
        createdByUserId: caller.userId,
      },
    })
    return this.get(id, caller)
  }

  /** Cancels a gift nobody claimed yet: its link stops working and its spot opens. Already gone: nothing to do. */
  async cancelGift(id: string, giftId: string, caller: Caller): Promise<OrganizerTrip> {
    await this.get(id, caller)
    await this.prisma.guestInvite.updateMany({
      where: { id: giftId, tripId: id, claimedAt: null, cancelledAt: null },
      data: { cancelledAt: new Date(), cancelledByUserId: caller.userId },
    })
    return this.get(id, caller)
  }

  /**
   * "Gift this spot" for someone already on the trip (issue #124): a gift covers what they have left to pay, in the
   * giver's name, and they're emailed the news. What they paid already stays paid; nothing moves.
   */
  async giftGuest(id: string, guestId: string, caller: Caller): Promise<OrganizerTrip> {
    const trip = await this.get(id, caller)
    const guest = trip.guests.find((g) => g.id === guestId)
    if (!guest) throw new NotFoundException('Guest not found')
    if (guest.status === 'declined')
      throw new BadRequestException(`${guest.firstName} was turned down`)
    if (guest.organizer) throw new BadRequestException('Organizers going on the trip owe nothing')
    if (!guest.terms)
      throw new BadRequestException(`${guest.firstName} hasn’t signed the trip agreement`)
    const left = totalDueCents(guest.terms) - guest.terms.paidCents - guest.terms.pendingCents
    if (left <= 0) throw new BadRequestException(`${guest.firstName} has nothing left to pay`)
    const giverName =
      (await this.clerk.contact(caller.userId)).name.trim().split(/\s+/)[0] || trip.organizerName
    await this.leftToPay(guest, () =>
      this.prisma.balanceAdjustment.create({
        data: {
          tripId: id,
          guestId,
          kind: 'gift',
          amountCents: left,
          reason: `Gift from ${giverName}`,
          createdByUserId: caller.userId,
        },
      })
    )
    const after = await this.get(id, caller)
    await this.sendGuestEmail('gift_given', after, guestId, { giftFrom: giverName })
    return after
  }

  /** The database checks the balance again with the guest's row locked: a payment reported a moment ago counts. */
  private async leftToPay(guest: Guest, write: () => Promise<unknown>): Promise<void> {
    try {
      await write()
    } catch (err) {
      if (!/more_than_left/.test(String(err))) throw err
      throw new BadRequestException(`That’s more than ${guest.firstName} has left to pay`)
    }
  }

  /** Lowering a guest's balance by `cents` must leave at least what they paid or reported. */
  private creditFits(guest: Guest, cents: number): void {
    if (!guest.terms) return
    const left = totalDueCents(guest.terms) - guest.terms.paidCents - guest.terms.pendingCents
    if (cents > left)
      throw new BadRequestException(
        left > 0
          ? `That’s more than the ${money(left)} ${guest.firstName} has left to pay`
          : `${guest.firstName} has nothing left to pay`
      )
  }

  /**
   * First come, first served: once confirmed payments pay a waiting guest's spot, they take the next one, in the order
   * spots were paid. When another organizer took the last spot a moment ago, the payment stays recorded and the guest
   * waits (they are the one refunded).
   */
  /**
   * A forwarded receipt confirmed a payment as trusted work (receipts/forwarded-receipts.service.ts): on a first come
   * trip it takes the next spot as an organizer's confirmation would. No person acts, so the guest's history says the
   * system accepted them.
   */
  async firstComeAcceptAsSystem(id: string, guestId: string): Promise<void> {
    await runAsSystem(() => this.firstComeAccept(id, guestId, { userId: '', isAdmin: false }, true))
  }

  private async firstComeAccept(
    id: string,
    guestId: string,
    caller: Caller,
    anyTrip = false
  ): Promise<void> {
    const trip = await this.get(id, caller, anyTrip)
    const guest = trip.guests.find((g) => g.id === guestId)
    if (
      trip.joinMode !== 'first_come' ||
      !guest ||
      guest.status !== 'interested' ||
      !guest.signedAt ||
      !guest.spotPaidAt ||
      guest.refundSentAt ||
      spotsLeft(trip, guestId) <= 0 ||
      aheadOf(trip, guestId)
    )
      return
    try {
      await roomFull(() =>
        this.prisma.guest.update({ where: { id: guestId }, data: { status: 'approved' } })
      )
    } catch (err) {
      if (!(err instanceof ConflictException && /Every spot/.test(err.message))) throw err
      return
    }
    await this.sendGuestEmail('accepted', await this.get(id, caller, anyTrip), guestId)
  }

  /**
   * Every trip, for the Admin toolbox: its owners' user ids and its going and interested counts. The admin's mark
   * reads every trip and its people but no guest row, so the counts come from the database (admin_trip_counts).
   */
  async listAll() {
    const rows = await this.prisma.trip.findMany({
      orderBy: { startDate: 'asc' },
      include: ownerIds,
    })
    // The admin reads no guest row, so its counts come from admin_trip_counts. Connected as the owner (row-level
    // security off) the admin mark isn't set, so count directly.
    const counts = rlsActive()
      ? await this.prisma.$queryRaw<GuestCounts[]>(Prisma.sql`SELECT * FROM "admin_trip_counts"()`)
      : await countGuests(this.prisma)
    return withCounts(rows, counts)
  }

  /**
   * The Admin toolbox's Metrics: people, trips and payments, all time and the last 30 days, sample trips left out.
   * The admin reads no guest, payment or terms row, so the numbers come from the database (admin_metrics).
   */
  async metrics(): Promise<AdminMetrics> {
    const row = rlsActive()
      ? (await this.prisma.$queryRaw<MetricsRow[]>(Prisma.sql`SELECT * FROM "admin_metrics"()`))[0]
      : await countMetrics(this.prisma)
    if (!row) throw new ForbiddenException('Admins only')
    const n = (v: number | bigint) => Number(v)
    const botRequests = await botRequestSummary(this.prisma)
    return {
      users: { total: n(row.users), recent: n(row.usersRecent) },
      trips: { total: n(row.trips), recent: n(row.tripsRecent) },
      liveTrips: n(row.liveTrips),
      payments: { total: n(row.payments), recent: n(row.paymentsRecent) },
      paymentCents: { total: n(row.paymentCents), recent: n(row.paymentCentsRecent) },
      paymentsWaiting: n(row.paymentsWaiting),
      loggedBy: {
        guest: n(row.loggedByGuest),
        organizer: n(row.loggedByOrganizer),
        email: n(row.loggedByEmail),
      },
      botRequests,
    }
  }

  /**
   * The admin seats itself on a trip, so it can open the trip's Trip Control panel as a member: as an organizer, or
   * as the owner of a trip that has none (one made before sign-in). The database logs every such change
   * (TripMember_9_admin_logged). Sample trips are reset by the seed, so a seat on one lasts until the next deploy.
   */
  async seat(id: string, caller: Caller, asOwner: boolean): Promise<void> {
    const trip = await this.prisma.trip.findUnique({
      where: { id },
      include: { members: { select: { userId: true, role: true } } },
    })
    if (!trip) throw new NotFoundException('Trip not found')
    if (trip.deletedAt) throw new BadRequestException('This trip is deleted')
    const mine = trip.members.find((m) => m.userId === caller.userId)
    const hasOwner = trip.members.some((m) => m.role === 'owner')
    if (asOwner && hasOwner && mine?.role !== 'owner')
      throw new BadRequestException('This trip already has an owner')
    if (asOwner && trip.isSample) throw new BadRequestException('Sample trips stay ownerless')
    if (mine && asOwner && mine.role !== 'owner') {
      // Already seated as an organizer: take over as the owner (the database logs the change).
      await this.prisma.tripMember.update({
        where: { tripId_userId: { tripId: id, userId: caller.userId } },
        data: { role: 'owner' },
      })
    } else if (!mine) {
      try {
        await this.prisma.tripMember.create({
          data: { tripId: id, userId: caller.userId, role: asOwner ? 'owner' : 'organizer' },
        })
        return // The seat itself is the log line (TripMember_9_admin_logged).
      } catch (err) {
        // A double click: the other request seated the admin first.
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'))
          throw err
      }
    }
    // Already on the trip: still a line for this look. Connected as the owner (row-level security off) the admin
    // mark isn't set, so the line is written directly.
    if (rlsActive()) await this.prisma.$executeRaw(Prisma.sql`SELECT "admin_log_open"(${id})`)
    else
      await this.prisma.accessLog.create({
        data: {
          tripId: id,
          actorUserId: caller.userId,
          action: 'open',
          subjectUserId: caller.userId,
        },
      })
  }
}

/** The room trigger's "no place left" (Guest_5_room_fits) as a 409 the page can show. */
export async function roomFull<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (err) {
    if (/trip_full/.test(String((err as Error).message)))
      throw new ConflictException('Every spot is taken')
    const name = /room_full:([^"\n]*)/.exec(String((err as Error).message))?.[1]
    if (name !== undefined)
      throw new ConflictException(`${name.trim()} is full. Pick another room.`)
    if (/That room is not on this trip/.test(String((err as Error).message)))
      throw new BadRequestException('That room is not on this trip')
    // Who looks after a guest (issue #11): the database's own checks, for a change that raced another.
    if (/manager_not_on_trip/.test(String(err)))
      throw new BadRequestException('Pick a guest on this trip who signed in to join')
    if (/Guest_tripId_email_key/.test(String(err)))
      throw new ConflictException(
        'That guest shares an email with another guest. Change one of them first.'
      )
    throw err
  }
}

interface GuestCounts {
  tripId: string
  going: number
  interested: number
}

const ownerIds = { members: { where: { role: 'owner' }, select: { userId: true } } } as const

/** Going and interested per trip, for the trips the caller can read (or `tripIds` of them). */
type MetricsRow = Record<
  | 'users'
  | 'usersRecent'
  | 'trips'
  | 'tripsRecent'
  | 'liveTrips'
  | 'payments'
  | 'paymentsRecent'
  | 'paymentCents'
  | 'paymentCentsRecent'
  | 'paymentsWaiting'
  | 'loggedByGuest'
  | 'loggedByOrganizer'
  | 'loggedByEmail',
  number | bigint
>

/** admin_metrics, for a database connection with row-level security off (the owner), where the admin mark isn't set. */
async function countMetrics(prisma: PrismaService): Promise<MetricsRow> {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const real = { trip: { isSample: false } }
  const [people, trips, tripsRecent, liveTrips, payments, waiting, logged] = await Promise.all([
    prisma.termsAcceptance.groupBy({ by: ['userId'], _min: { acceptedAt: true } }),
    prisma.trip.count({ where: { isSample: false } }),
    prisma.trip.count({ where: { isSample: false, createdAt: { gte: since } } }),
    prisma.trip.count({
      where: {
        isSample: false,
        published: true,
        deletedAt: null,
        guests: { some: { status: 'approved' } },
      },
    }),
    prisma.payment.findMany({
      where: { ...real, status: 'confirmed' },
      select: { decidedAt: true, receivedPaymentAmount: true },
    }),
    prisma.payment.count({ where: { ...real, status: 'reported' } }),
    prisma.payment.groupBy({ by: ['loggedBy'], where: real, _count: { _all: true } }),
  ])
  const recent = payments.filter((p) => p.decidedAt && p.decidedAt >= since)
  const cents = (ps: typeof payments) =>
    ps.reduce((sum, p) => sum + (p.receivedPaymentAmount ?? 0), 0)
  const by = (who: string) => logged.find((l) => l.loggedBy === who)?._count._all ?? 0
  return {
    users: people.length,
    usersRecent: people.filter((p) => p._min.acceptedAt && p._min.acceptedAt >= since).length,
    trips,
    tripsRecent,
    liveTrips,
    payments: payments.length,
    paymentsRecent: recent.length,
    paymentCents: cents(payments),
    paymentCentsRecent: cents(recent),
    paymentsWaiting: waiting,
    loggedByGuest: by('guest'),
    loggedByOrganizer: by('organizer'),
    loggedByEmail: by('email'),
  }
}

async function countGuests(prisma: PrismaService, tripIds?: string[]): Promise<GuestCounts[]> {
  const groups = await prisma.guest.groupBy({
    by: ['tripId', 'status'],
    where: tripIds ? { tripId: { in: tripIds } } : undefined,
    _count: { _all: true },
  })
  return groups.reduce<GuestCounts[]>((out, g) => {
    let c = out.find((x) => x.tripId === g.tripId)
    if (!c) out.push((c = { tripId: g.tripId, going: 0, interested: 0 }))
    if (g.status === 'approved') c.going += g._count._all
    else if (g.status === 'interested') c.interested += g._count._all
    return out
  }, [])
}

/** A trip list's rows: the summary, its owners' ids (the controller names them), and its sign-up counts. */
function withCounts(
  rows: (Parameters<typeof toTripSummary>[0] & {
    maxGuests: number | null
    joinMode: string
    deletedAt: Date | null
    members: { userId: string }[]
  })[],
  counts: GuestCounts[]
) {
  return Promise.all(
    rows.map(({ members, ...row }) => {
      const c = counts.find((x) => x.tripId === row.id) ?? { going: 0, interested: 0 }
      return withCoverLink({
        ...toTripSummary(row),
        ownerIds: members.map((m) => m.userId),
        guestCount: c.going + c.interested,
        goingCount: c.going,
        interestedCount: c.interested,
        maxGuests: row.maxGuests,
        joinMode: row.joinMode,
        // Deleted: when it's erased (Your trips offers Restore until then; the Admin toolbox shows it).
        eraseOn: row.deletedAt ? eraseOn(row.deletedAt) : null,
      })
    })
  )
}

/** Spots left for this guest: the limit less the other guests accepted and the spots gift links hold. */
function spotsLeft(trip: OrganizerTrip, guestId: string): number {
  return trip.maxGuests === null
    ? Infinity
    : trip.maxGuests -
        openGifts(trip) -
        trip.guests.filter((g) => g.status === 'approved' && g.id !== guestId).length
}

/**
 * First come, first served goes in the order spots were paid: a waiting guest whose spot was paid earlier (and not
 * refunded) is ahead of this one.
 */
function aheadOf(trip: OrganizerTrip, guestId: string): Guest | undefined {
  if (trip.joinMode !== 'first_come' || !trip.collectsPayments) return undefined
  const paidAt = trip.guests.find((g) => g.id === guestId)?.spotPaidAt ?? new Date().toISOString()
  return trip.guests.find(
    (g) =>
      g.id !== guestId &&
      g.status === 'interested' &&
      g.signedAt &&
      g.spotPaidAt &&
      !g.refundSentAt &&
      g.spotPaidAt < paidAt
  )
}

/** The editor's key dates, with each one only organizers see keeping the Mark done it had (same day and words). */
export function keepDone(before: TripKeyDate[], after: TripKeyDate[]): TripKeyDate[] {
  const done = new Map(
    before
      .filter((k) => k.organizersOnly && k.doneOn)
      .map((k) => [`${k.date} ${k.label}`, k.doneOn as string])
  )
  return after.map((k) => {
    const next: TripKeyDate = { ...k }
    delete next.doneOn
    const on = k.organizersOnly ? done.get(`${k.date} ${k.label}`) : undefined
    if (on) next.doneOn = on
    return next
  })
}
