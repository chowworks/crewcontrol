import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { RateLimiter } from '../core/rate-limit'
import { runAsPublic, runAsSystem } from '../core/tenant-context'
import { EmailsService } from '../messaging/emails.service'
import { daysWithPhotoLinks, withPhotoLinks } from '../photos/photo-bucket'
import { PrismaService } from '../prisma/prisma.service'
import { forwardTo, receiptsConfig, receiptsEmail } from '../receipts/receipts-config'
import { TermsService } from '../terms/terms.service'
import {
  adjustmentsOf,
  goingRole,
  optionsOf,
  paymentMethodsOf,
  paymentsOf,
  sectionsOf,
  itineraryOf,
  toSignedAgreement,
} from '../trips/trip-mapper'
import { guestPlan, type SharedPlanCopy, type SharedPlanGift } from '../trips/shared-plan'
import { sameName, splitName } from '../trips/trip-input'
import {
  fillAgreementNames,
  organizerPartOf,
  ownPartOf,
  roomPrice,
  paymentMethodLabel,
  roomsPricedApart,
  type AddOnPick,
  type ClaimInput,
  type JoinInput,
  type SignNowInput,
  type GiftOccasion,
  type JoinView,
  type SharedRoomPlan,
  type MyActions,
  type MyGuest,
  type PaymentMethod,
  type PaymentReport,
  type TripItinerary,
  itineraryForGuests,
} from '../trips/trip-types'
import { roomFull, TripsService } from '../trips/trips.service'
import { addOnRefusal } from '../trips/add-ons'
import {
  agreementPreview,
  money,
  organizerTerms,
  hashOf,
  organizerWords,
  refundTerms,
  TEMPLATE_VERSION,
  termsOf,
} from './agreement'
import { findGift } from './gift-link'
import { canPay, owed } from './guest-pay'
import { sendText } from './send-text'

/** Where guests open the web app, for links in texts: the first of FRONTEND_URL's addresses. */
// An email already on the trip, refused: three a person per trip every 10 minutes, so nobody can test one email
// after another to learn who joined.
const emailRefusals = new RateLimiter(
  3,
  10 * 60_000,
  'Too many tries. Wait a few minutes and try again.'
)

const webUrl = () => (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',')[0].trim()

/**
 * Joining a trip, for a signed-in guest: read the agreement, sign it with the form, then report their payments. The trip
 * itself is read as a public page (a person who hasn't joined can't read the trip row); everything about the guest
 * is read and written as the guest, whom row-level security keeps to their own rows (migration
 * 20261023020000_join_and_agreements). Payment instructions reach a guest only here, once they've joined (and, on an
 * accept-first trip, once the organizer accepted them).
 */
/** A place a gift can still go to: waiting to be accepted, signed, nothing paid, and no gift on it already. */
function giftable(row: {
  status: string
  agreement: unknown
  payments: { status: string }[]
  adjustments: { kind: string }[]
}): boolean {
  return (
    row.status === 'interested' &&
    row.agreement !== null &&
    !row.payments.some((p) => ['reported', 'confirmed'].includes(p.status)) &&
    !row.adjustments.some((a) => a.kind === 'gift')
  )
}

@Injectable()
export class JoinService {
  private readonly logger = new Logger(JoinService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly trips: TripsService,
    private readonly terms: TermsService,
    private readonly clerk: ClerkService,
    private readonly emails: EmailsService
  ) {}

  /**
   * The join page for the caller: their own place on the trip, and the travelers they signed up and look after (issue
   * #11). A traveler someone else signed up with one of the caller's emails is offered to them (`claimable`); it
   * becomes theirs only when they say it's them (`claim`).
   */
  async view(slug: string, caller: Caller, giftToken?: string): Promise<JoinView> {
    const trip = await runAsPublic(() => this.trips.getPublic(slug))
    const include = {
      agreement: true,
      payments: true,
      // A guest sees the credits and charges that count, not ones the organizer took back.
      adjustments: { where: { removedAt: null } },
      trip: {
        select: {
          paymentInstructions: true,
          paymentMethods: true,
          receiptsAddress: true,
          options: true,
          sections: true,
          itinerary: true,
          startDate: true,
          endDate: true,
        },
      },
    } as const
    const where = {
      trip: { slug },
      OR: [{ userId: caller.userId }, { managedByUserId: caller.userId }],
    }
    const rows = await this.prisma.guest.findMany({ where, include, orderBy: { createdAt: 'asc' } })
    // Someone who joined themselves by mistake ("Not me") is offered the right place again once an organizer turns
    // down theirs, if nothing was paid on it (claim_managed_guest decides).
    const own = rows.find((r) => r.userId === caller.userId)
    const signedBy =
      own &&
      (own.status !== 'declined' ||
        own.payments.some((p) => ['reported', 'confirmed', 'refunded'].includes(p.status)))
        ? null
        : await this.claimable(slug, caller, false)
    // Going as an organizer counts only while they still run the trip; removed, they sign the agreement next.
    const runs = own?.organizerGoingAt
      ? await this.trips.runsTrip(own.tripId, caller.userId)
      : false
    const mine = (row: (typeof rows)[number]): MyGuest => {
      const payments = paymentsOf(row.payments)
      const adjustments = adjustmentsOf(row.adjustments)
      const going = goingRole(row, (userId) => runs && userId === caller.userId)
      // A trip that doesn't collect payments (issue #153) has nothing to sign and shows nobody how to pay.
      const role = { ...going, mustSign: trip.collectsPayments && going.mustSign }
      // No signature, no nudges: how to pay waits until they sign.
      const pay = trip.collectsPayments && canPay(trip.joinMode, row) && !role.mustSign
      return {
        id: row.id,
        status: row.status as MyGuest['status'],
        firstName: row.firstName,
        lastName: row.lastName,
        spotPaidAt: row.spotPaidAt?.toISOString() ?? null,
        refundSentAt: row.refundSentAt?.toISOString() ?? null,
        droppedOutAt: row.droppedOutAt?.toISOString() ?? null,
        waitlistedAt: row.waitlistedAt?.toISOString() ?? null,
        offeredAt: row.offeredAt?.toISOString() ?? null,
        roomId: row.roomId,
        // An organizer going on their own trip signed nothing (issue #53): theirs are a $0 price plus charges.
        terms: !trip.collectsPayments
          ? null
          : row.agreement
            ? termsOf(row.agreement, payments, adjustments)
            : row.organizerGoingAt && !role.organizer
              ? organizerTerms(trip, payments, adjustments)
              : row.organizerGoingAt
                ? organizerTerms(
                    trip,
                    payments,
                    adjustments,
                    ownPartOf(optionsOf(row.trip)),
                    organizerPartOf(
                      optionsOf(row.trip),
                      row.roomId
                        ? roomPrice(
                            trip.rooms.find((r) => r.id === row.roomId),
                            trip.costPerPersonCents
                          )
                        : null
                    )
                  )
                : null,
        agreement: row.agreement ? toSignedAgreement(row.agreement) : null,
        payments,
        adjustments,
        paymentMethods: pay ? paymentMethodsOf(row.trip) : [],
        paymentInstructions: pay ? row.trip.paymentInstructions : '',
        // Where to forward a receipt instead of reporting by hand, under the same rule as how to pay.
        receiptsEmail: pay && receiptsConfig() ? receiptsEmail(row.trip.receiptsAddress) : null,
        organizerTripId: role.organizer ? row.tripId : null,
        ownPartCents: role.organizer ? ownPartOf(optionsOf(row.trip)) : 0,
        mustSign: role.mustSign,
      }
    }
    const tripId = await this.tripId(slug)
    // Opened from a gift link they can claim (issue #124): the agreements say the spot is a gift.
    // Already on the trip, still waiting and with nothing paid (they joined without the link), they can claim it too.
    const gift =
      giftToken && (!own || giftable(own))
        ? await this.claimableGift(giftToken, tripId, caller)
        : null
    // Signed in here with no place on the trip yet: remembered for join nudges (issue #176).
    if (rows.length === 0 && signedBy === null)
      await this.noteStart(tripId, caller.userId, gift !== null)
    const facts = {
      ...trip,
      organizers: await this.trips.organizerContacts(tripId),
      giftFrom: own ? null : (gift?.giverName ?? null),
    }
    // Sections for accepted guests only (issue #85) reach the caller once they, or a traveler they look after, are in.
    const accepted = rows.find((r) => r.status === 'approved')
    return {
      trip,
      agreement: agreementPreview(facts),
      agreementOnBehalf: agreementPreview(facts, true),
      me: own ? mine(own) : null,
      managed: rows.filter((r) => r !== own).map(mine),
      claimable: signedBy === null ? null : { signedBy },
      termsOfUse: await this.terms.status(caller.userId, 'use'),
      // A room priced apart from the trip has its own agreement, at its price (issue #30).
      roomAgreements: trip.rooms
        .filter((r) => r.priceCents !== trip.costPerPersonCents)
        .map((r) => {
          const room = { ...facts, costPerPersonCents: r.priceCents, paymentPlan: r.paymentPlan }
          return {
            roomId: r.id,
            agreement: agreementPreview(room),
            agreementOnBehalf: agreementPreview(room, true),
          }
        })
        .concat(
          // A room one guest can take alone has an agreement at that price too.
          trip.rooms.flatMap((r) => {
            if (!r.wholeRoom) return []
            const room = {
              ...facts,
              costPerPersonCents: r.priceCents + r.wholeRoom.extraCents,
              paymentPlan: r.wholeRoom.paymentPlan,
            }
            return [
              {
                roomId: r.id,
                wholeRoom: true,
                agreement: agreementPreview(room),
                agreementOnBehalf: agreementPreview(room, true),
              },
            ]
          })
        ),
      // Who's in each room, so guests picking one see who they'd share with. Never on the public page.
      roomGuests:
        trip.rooms.length > 0 ? await runAsPublic(() => this.trips.roomGuests(tripId)) : [],
      sections: accepted
        ? (await withPhotoLinks({ photos: [], sections: sectionsOf(accepted.trip) })).sections
        : null,
      // The itinerary too (issue #174), one for accepted guests only included, the trip's own days only.
      itinerary: accepted ? await guestItinerary(accepted.trip) : null,
      floorPlan: accepted
        ? await this.floorPlan(
            tripId,
            rows.map((r) => r.id)
          )
        : null,
      gift: gift && { giverName: gift.giverName, name: gift.name, occasion: gift.occasion },
    }
  }

  /**
   * Remembers that someone started joining (issue #176), so the hourly run can nudge them to finish if the trip asks
   * for it. Not someone who runs the trip. Opened from a gift link they can claim, they're marked and never nudged, so
   * no email spoils the surprise. A failure is logged and never stops the page.
   */
  private async noteStart(tripId: string, userId: string, fromGift: boolean): Promise<void> {
    try {
      if (await this.trips.runsTrip(tripId, userId)) return
      await runAsSystem(() =>
        this.prisma.joinStart.upsert({
          where: { tripId_userId: { tripId, userId } },
          create: { tripId, userId, fromGift },
          update: fromGift ? { fromGift: true } : {},
        })
      )
    } catch (err) {
      this.logger.warn(`Couldn't note a join start: ${err instanceof Error ? err.message : err}`)
    }
  }

  /**
   * The gift behind a gift link (issue #124), when the caller can claim it on this trip: not claimed or cancelled, and,
   * when the giver named an email, the caller signed in with it. null otherwise.
   */
  private async claimableGift(token: string, tripId: string, caller: Caller) {
    const gift = await findGift(this.prisma, token)
    if (!gift || gift.tripId !== tripId || gift.claimedAt || gift.cancelledAt) return null
    if (gift.email && !(await this.clerk.verifiedEmails(caller.userId)).includes(gift.email))
      return null
    return { ...gift, occasion: gift.occasion as GiftOccasion }
  }

  /**
   * The floor plan the organizer shared, if they did. The database gives it only to an accepted guest of the trip (or
   * someone who looks after one), with the accepted guests' names to put on it.
   */
  private async floorPlan(tripId: string, yours: string[]): Promise<SharedRoomPlan | null> {
    const [row] = await this.prisma.$queryRaw<
      {
        shared: SharedPlanCopy
        sharedAt: Date
        accepted: { id: string; firstName: string; lastName: string }[]
        gifts: SharedPlanGift[]
      }[]
    >`SELECT * FROM "guest_room_plan"(${tripId})`
    // Shared with no names: accepted guests see it as everyone else does, on the trip page.
    if (!row || row.shared.names === false) return null
    return guestPlan(row.shared, row.sharedAt, row.accepted, yours, row.gifts)
  }

  private async tripId(slug: string): Promise<string> {
    const { id } = await runAsPublic(() =>
      this.prisma.trip.findUniqueOrThrow({ where: { slug }, select: { id: true } })
    )
    return id
  }

  /** The name someone signed the caller up with on this trip, if any; with `take`, that place becomes theirs. */
  private async claimable(slug: string, caller: Caller, take: boolean): Promise<string | null> {
    const emails = await this.clerk.verifiedEmails(caller.userId)
    if (emails.length === 0) return null
    const [{ signer }] = await this.prisma.$queryRaw<{ signer: string | null }[]>`
      SELECT "claim_managed_guest"(${slug}, ${emails}::TEXT[], ${take}) AS signer`
    return signer
  }

  /**
   * "That's me": the caller takes over the place someone signed them up with (issue #11), accepting Travel HQ's Terms
   * of Use if they haven't. The agreement stays the one signed for them, and the person who signed still sees them.
   */
  async claim(
    slug: string,
    input: ClaimInput,
    caller: Caller,
    from: { ip: string; userAgent: string }
  ): Promise<JoinView> {
    const { me, claimable, termsOfUse } = await this.view(slug, caller)
    if (me && me.status !== 'declined')
      throw new ConflictException('You’ve already joined this trip')
    if (!claimable) throw new NotFoundException('Nobody signed you up for this trip')
    if (!termsOfUse.accepted && input.termsVersion !== termsOfUse.version)
      throw new ConflictException(
        input.termsVersion
          ? 'Travel HQ’s Terms of Use changed since you opened this page. Read them again, then try again.'
          : 'Tick the box to agree to Travel HQ’s Terms of Use.'
      )
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "claim_managed_guest"(${slug}, ${await this.clerk.verifiedEmails(caller.userId)}::TEXT[], true)`
      if (!termsOfUse.accepted) await this.terms.record(tx, caller.userId, ['use'], from)
    })
    if (!termsOfUse.accepted) this.terms.remember(caller.userId, ['use'])
    return this.view(slug, caller)
  }

  /**
   * A gift claimed by someone already on the trip (issue #124; owner's decision 2026-11-28, "I should never have to
   * accept"): they joined without the gift link, so their place takes the gift now, accepted with nothing to pay.
   */
  async claimGift(slug: string, token: string, caller: Caller): Promise<JoinView> {
    const view = await this.view(slug, caller, token)
    if (!view.me || !view.gift)
      throw new ConflictException(
        'This gift can’t be claimed: it was used or cancelled, or it’s for someone else.'
      )
    const [row] = await this.prisma.$queryRaw<{ ok: boolean }[]>`
      SELECT "claim_gift"(${token}, ${view.me.id}) AS ok`
    if (!row?.ok) throw new ConflictException('This gift was claimed or cancelled.')
    const name = `${view.me.firstName} ${view.me.lastName}`.trim()
    await this.trips.sendGiftClaimed(token, name, view.trip.name, webUrl())
    return this.view(slug, caller)
  }

  /**
   * Someone who took a spot as an organizer and was then removed from the trip's People screen signs the trip agreement
   * to keep it (owner's decision, 2026-12-10): the agreement at their room's price, as anyone joining now signs it.
   * Their spot, room and the charges on their balance stay as they were.
   */
  async signNow(
    slug: string,
    input: SignNowInput,
    caller: Caller,
    from: { ip: string; userAgent: string }
  ): Promise<JoinView> {
    const view = await this.view(slug, caller)
    const { trip, me, termsOfUse } = view
    if (!me?.mustSign) throw new ConflictException('There’s nothing for you to sign on this trip.')
    const agreement = (
      view.roomAgreements.find((r) => r.roomId === me.roomId && !r.wholeRoom) ?? view
    ).agreement
    if (input.agreementHash !== agreement.textHash)
      throw new ConflictException(
        'The trip’s details changed since you opened this page. Read the agreement again, then sign.'
      )
    if (!sameName(input.typedName, `${me.firstName} ${me.lastName}`))
      throw new BadRequestException(`Type your full name, ${me.firstName} ${me.lastName}`.trim())
    if (!termsOfUse.accepted && input.termsVersion !== termsOfUse.version)
      throw new ConflictException(
        input.termsVersion
          ? 'Travel HQ’s Terms of Use changed since you opened this page. Read them again, then sign.'
          : 'Tick the box to agree to Travel HQ’s Terms of Use.'
      )
    const room = trip.rooms.find((r) => r.id === me.roomId)
    const plan = room?.paymentPlan ?? trip.paymentPlan
    const tripId = await this.tripId(slug)
    const organizers = organizerWords({
      organizerName: trip.organizerName,
      organizers: await this.trips.organizerContacts(tripId),
    })
    await this.prisma.$transaction(async (tx) => {
      await tx.agreementSignature.create({
        data: {
          tripId,
          guestId: me.id,
          templateVersion: TEMPLATE_VERSION,
          text: agreement.text,
          textHash: hashOf(agreement.text),
          priceCents: room?.priceCents ?? trip.costPerPersonCents,
          installmentCount: trip.installmentCount,
          schedule: plan as unknown as Prisma.InputJsonValue,
          startDate: trip.startDate,
          endDate: trip.endDate,
          refundTerms: refundTerms(
            organizers,
            trip.joinMode,
            trip.refundPolicy,
            plan[0].amountCents
          ),
          typedName: input.typedName,
          ipAddress: from.ip.slice(0, 64),
          userAgent: from.userAgent.slice(0, 500),
        },
      })
      if (!termsOfUse.accepted) await this.terms.record(tx, caller.userId, ['use'], from)
    })
    if (!termsOfUse.accepted) this.terms.remember(caller.userId, ['use'])
    return this.view(slug, caller)
  }

  /** Joins the trip and signs its agreement, as one step: there is no sign-up without a signature. */
  async join(
    slug: string,
    input: JoinInput,
    caller: Caller,
    from: { ip: string; userAgent: string }
  ): Promise<JoinView> {
    const view = await this.view(slug, caller, input.gift)
    const { trip, me, termsOfUse } = view
    const onBehalf = Boolean(input.onBehalf)
    // A gift is claimed by the person it's for, signing for themselves (issue #124).
    if (input.gift && (onBehalf || !view.gift))
      throw new ConflictException(
        'This gift can’t be claimed: it was used or cancelled, or it’s for someone else.'
      )
    // The room they pick sets their price and plan, when it's priced apart from the trip (issue #30).
    const room = trip.rooms.find((r) => r.id === input.roomId)
    // "Room to myself": only while the room offers it and every place in it is free.
    const whole = input.wholeRoom ? room?.wholeRoom : null
    if (input.wholeRoom && room && !whole)
      throw new ConflictException(
        'Someone already took a place in that room, so you can’t have it to yourself. Pick again.'
      )
    const priced =
      view.roomAgreements.find((r) => r.roomId === input.roomId && !r.wholeRoom === !whole) ?? view
    const roomPriceCents = room?.priceCents ?? trip.costPerPersonCents
    const priceCents = roomPriceCents + (whole?.extraCents ?? 0)
    const plan = whole?.paymentPlan ?? room?.paymentPlan ?? trip.paymentPlan
    // Someone signing up a traveler they look after signs the agreement on that traveler's behalf.
    const agreement = onBehalf ? priced.agreementOnBehalf : priced.agreement
    if (me && !onBehalf) throw new ConflictException('You’ve already joined this trip')
    if (trip.sampleJoinOff)
      throw new ConflictException('This is a sample trip, so nobody can join it.')
    // Sign-ups close for good on the trip's first day, on its own clock (issue #88; owner's decision, 2026-11-15).
    if (trip.signupsClosed)
      throw new ConflictException('Sign-ups for this trip closed when it started.')
    // A save the date takes "I'm interested", never a signature (issue #47).
    if (trip.saveTheDate)
      throw new ConflictException(
        'Sign-ups for this trip aren’t open yet. Say you’re interested instead.'
      )
    // Three emails refused in ten minutes: no more joining this trip until the time is up.
    emailRefusals.check(`${caller.userId}:${slug}`)
    // A trip that doesn't collect payments (issue #153; owner's decision, 2026-12-07) has no agreement to sign: the
    // join form and the Terms of Use are the whole step.
    const signs = trip.collectsPayments
    if (signs && !input.agreed) throw new BadRequestException('Sign the trip agreement to join')
    if (signs && input.agreementHash !== agreement.textHash)
      throw new ConflictException(
        'The trip’s details changed since you opened this page. Read the agreement again, then sign.'
      )
    // Someone who hasn't accepted Travel HQ's current Terms of Use accepts them here, with the signature.
    if (!termsOfUse.accepted && input.termsVersion !== termsOfUse.version)
      throw new ConflictException(
        input.termsVersion
          ? 'Travel HQ’s Terms of Use changed since you opened this page. Read them again, then sign.'
          : 'Tick the box to agree to Travel HQ’s Terms of Use.'
      )
    // A full trip keeps taking sign-ups: the database puts them on the waitlist (guest_waitlist).
    if (input.roomId && !trip.rooms.some((r) => r.id === input.roomId))
      throw new BadRequestException('That room is not on this trip')
    if (
      !input.roomId &&
      trip.rooms.length > 0 &&
      (trip.options.roomRequired ||
        (trip.collectsPayments && roomsPricedApart(trip.rooms, trip.costPerPersonCents)))
    )
      throw new BadRequestException('Pick a room to join')
    // Add-ons picked as they sign (issue #14): offered, open and with a place left; never on a gift (no prices).
    const addOns = (input.addOnIds ?? []).map((id) => {
      const a = trip.addOns.find((x) => x.id === id)
      if (!a || !signs || input.gift)
        throw new ConflictException('That add-on isn’t offered any more. Open the page again.')
      if (a.closed) throw new ConflictException(`The last day to add ${a.name} has passed.`)
      if (a.left === 0) throw new ConflictException(`${a.name} is full: every place was taken.`)
      return a
    })
    const tripId = await this.tripId(slug)
    // The refund terms kept with the signature name the organizers as the agreement does.
    const organizers = organizerWords({
      organizerName: trip.organizerName,
      organizers: await this.trips.organizerContacts(tripId),
    })
    const [firstName, lastName] = splitName(input.name)
    // Signing for someone, the text kept names both of them, as the screen showed it (fillAgreementNames).
    const signedText = onBehalf
      ? fillAgreementNames(agreement.text, input.typedName, input.name)
      : agreement.text
    let guestId = ''
    try {
      await roomFull(() =>
        this.prisma.$transaction(async (tx) => {
          const guest = await tx.guest.create({
            data: {
              tripId,
              ...(onBehalf ? { managedByUserId: caller.userId } : { userId: caller.userId }),
              firstName,
              lastName,
              email: input.email,
              phone: input.phone,
              roomId: input.roomId ?? null,
              roomNote: trip.options.roomChoice ? (input.roomNote ?? '') : '',
              // The upgrade is in their signed price; the room's own price is what moves compare to.
              ...(whole
                ? { wholeRoomId: input.roomId, roomPriceSettledCents: roomPriceCents }
                : {}),
            },
          })
          // Someone who lands on the waitlist picks add-ons once a spot opens (they hold no place while they wait).
          const kept = guest.waitlistedAt && !guest.offeredAt ? [] : addOns
          if (signs)
            await tx.agreementSignature.create({
              data: {
                tripId,
                guestId: guest.id,
                templateVersion: TEMPLATE_VERSION,
                text: signedText,
                textHash: hashOf(signedText),
                priceCents,
                installmentCount: trip.installmentCount,
                // The plan the agreement quoted: their schedule, like their price, is what they signed.
                schedule: plan as unknown as Prisma.InputJsonValue,
                startDate: trip.startDate,
                endDate: trip.endDate,
                refundTerms: refundTerms(
                  organizers,
                  trip.joinMode,
                  trip.refundPolicy,
                  plan[0].amountCents
                ),
                typedName: input.typedName,
                ...(onBehalf ? { signedByUserId: caller.userId } : {}),
                ipAddress: from.ip.slice(0, 64),
                userAgent: from.userAgent.slice(0, 500),
                // The add-ons they picked, as the form showed them; their charges are added just below.
                addOns: kept.map((a) => ({ name: a.name, priceCents: a.priceCents })),
              },
            })
          // Each add-on is a charge on their balance, at the trip's price for it (add_on_fits).
          for (const a of kept)
            await tx.balanceAdjustment
              .create({
                data: {
                  tripId,
                  guestId: guest.id,
                  kind: 'charge',
                  amountCents: a.priceCents,
                  reason: a.name,
                  addOnId: a.id,
                  createdByUserId: caller.userId,
                },
              })
              .catch((err: unknown) => {
                throw addOnRefusal(err, a.name, onBehalf ? firstName : 'You') ?? err
              })
          if (!termsOfUse.accepted) await this.terms.record(tx, caller.userId, ['use'], from)
          guestId = guest.id
        })
      )
      if (!termsOfUse.accepted) this.terms.remember(caller.userId, ['use'])
    } catch (err) {
      if (/too_many_travelers/.test(String(err)))
        throw new ConflictException('You can sign up at most 10 travelers on a trip.')
      // A traveler signed up with the email of someone who joined themselves: that person is on the trip already.
      const emailTaken = /email_taken/.test(String(err))
      if (
        emailTaken ||
        (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
      ) {
        if (
          !emailTaken &&
          err instanceof Prisma.PrismaClientKnownRequestError &&
          String(err.meta?.target ?? '').includes('userId')
        )
          throw new ConflictException('You’ve already joined this trip')
        // Never say whose email it is, stop anyone trying one email after another, and tell the organizers in the
        // trip log who tried (owner's decision, 2026-10-24).
        // The try that reaches the limit is logged as blocked; joining this trip waits out the ten minutes.
        const key = `${caller.userId}:${slug}`
        emailRefusals.hit(key)
        let blocked = false
        try {
          emailRefusals.check(key)
        } catch {
          blocked = true
        }
        await this.prisma
          .$executeRaw`SELECT "log_refused_email"(${slug}, ${input.name}, ${input.email}, ${input.phone}, ${from.ip}, ${from.userAgent}, ${blocked})`
        throw new ConflictException('This email can’t be used.')
      }
      throw err
    }
    // The gift they came from: accepted, with its price covered. Taken by someone else in the meantime (or refused:
    // the join is already saved, so it stands), they stay signed up as anyone else would be.
    const gifted =
      view.gift !== null &&
      input.gift !== undefined &&
      (
        await this.prisma.$queryRaw<{ ok: boolean }[]>`
          SELECT "claim_gift"(${input.gift}, ${guestId}) AS ok`.catch((err: unknown) => {
          new Logger(JoinService.name).error(`Gift not claimed on ${slug}: ${String(err)}`)
          return []
        })
      )[0]?.ok === true
    // First to join gets in, on a trip that doesn't collect payments (issue #153): accepted at once while spots are
    // left (accept_on_join decides, and puts them on the waitlist if someone took the last spot first).
    if (!signs && trip.joinMode === 'first_come')
      await this.prisma.$queryRaw`SELECT "accept_on_join"(${guestId}) AS ok`
    // The copy of record (the guest's join page keeps it too): a text (mocked) and the "joined" email, whose wording
    // the admin edits on the Emails page. Neither failing undoes the join.
    const joined = await this.view(slug, caller)
    if (onBehalf) {
      const signer = await this.clerk.contact(caller.userId)
      // With no agreement (issue #153) nobody typed a name: the signer's own name from sign-in stands in.
      const signedBy = input.typedName || signer.name.trim() || 'Someone'
      await sendText(
        input.phone,
        (signs
          ? `${signedBy} signed ${firstName} up for ${trip.name} and signed the trip agreement for them. `
          : `${signedBy} signed ${firstName} up for ${trip.name}. `) +
          (joined.managed.at(-1)?.waitlistedAt
            ? `${firstName} is on the waitlist: ${trip.organizerName} will text if a spot opens. `
            : '') +
          `Details: ${webUrl()}/t/${slug}/join`
      )
      // Their copy to whoever signed, and word to the traveler when the traveler's email is their own (issue #46).
      const traveler = joined.managed.at(-1)
      if (traveler) {
        const facts = {
          phone: input.phone,
          paymentMethods: traveler.paymentMethods,
          paymentInstructions: traveler.paymentInstructions,
          receiptsEmail: traveler.receiptsEmail,
          replyTo: (await this.trips.organizerContact(tripId))?.email || undefined,
          signedBy,
        }
        const view = { trip: joined.trip, me: traveler }
        if (signer.email)
          await this.emails.sendToGuest(
            'signed_up_for',
            view,
            { ...facts, email: signer.email },
            webUrl()
          )
        if (input.email.toLowerCase() !== signer.email.toLowerCase())
          await this.emails.sendToGuest(
            'signed_up_by',
            view,
            { ...facts, email: input.email },
            webUrl()
          )
      }
      return joined
    }
    await sendText(
      input.phone,
      (signs ? `You signed the trip agreement for ${trip.name}. ` : `You joined ${trip.name}. `) +
        (gifted
          ? `Your spot is a gift from ${view.gift!.giverName}, so there's nothing to pay. You're in: `
          : joined.me?.waitlistedAt
            ? `The trip is full, so you're on the waitlist. ${trip.organizerName} will text you if a spot opens: `
            : !signs
              ? joined.me?.status === 'approved'
                ? `You're in: `
                : `${trip.organizerName} will look at your spot next: `
              : trip.joinMode === 'accept_first'
                ? `Your copy, and how to pay ${trip.organizerName} once you're accepted: `
                : `Your copy and how to pay ${trip.organizerName}: `) +
        `${webUrl()}/t/${slug}/join`
    )
    // The email has the trip's payment details for every guest; its wording shows them only to one who can pay.
    const pays = (
      await this.prisma.guest.findFirst({
        where: { userId: caller.userId, trip: { slug } },
        select: {
          trip: {
            select: { paymentMethods: true, paymentInstructions: true, receiptsAddress: true },
          },
        },
      })
    )?.trip
    await this.emails.sendToGuest(
      gifted ? 'gift_joined' : 'joined',
      joined,
      {
        email: input.email,
        phone: input.phone,
        paymentMethods: pays ? paymentMethodsOf(pays) : [],
        paymentInstructions: pays?.paymentInstructions ?? '',
        receiptsEmail: pays ? forwardTo(pays.receiptsAddress) : null,
        replyTo: (await this.trips.organizerContact(tripId))?.email || undefined,
        ...(gifted ? { giftFrom: view.gift!.giverName } : {}),
      },
      webUrl()
    )
    // The giver and the trip's owners hear that the gift was claimed (owner's decision, 2026-11-28).
    if (gifted) await this.trips.sendGiftClaimed(input.gift!, input.name, trip.name, webUrl())
    return joined
  }

  /**
   * A guest adds an add-on after signing (issue #14; owner's decision, 2026-12-18), for themselves or a traveler they
   * look after: a charge on that traveler's balance like the organizer's own (no new signature), with a line in their
   * history and an email to the trip's owners. Only one who signed, isn't turned down and whose spot isn't a gift.
   */
  async pickAddOn(slug: string, input: AddOnPick, caller: Caller): Promise<JoinView> {
    const { trip, me, managed } = await this.view(slug, caller)
    const g = [me, ...managed].find((x) => x?.id === input.guestId)
    if (!g) throw new NotFoundException('Join the trip first')
    const a = trip.addOns.find((x) => x.id === input.addOnId)
    if (!a) throw new ConflictException('That add-on isn’t offered any more. Open the page again.')
    const who = g === me ? 'You' : g.firstName
    if (!g.agreement) throw new BadRequestException('Sign the trip agreement first')
    if (g.status === 'declined' || g.adjustments.some((x) => x.kind === 'gift'))
      throw new ForbiddenException(`${a.name} can’t be added for ${who === 'You' ? 'you' : who}.`)
    if (g.status !== 'approved' && g.waitlistedAt && !g.offeredAt)
      throw new ConflictException(
        `Add-ons open once ${who === 'You' ? 'you’re' : `${who} is`} off the waitlist.`
      )
    if (g.adjustments.some((x) => x.addOnId === a.id))
      throw new ConflictException(`${who} already ${who === 'You' ? 'have' : 'has'} ${a.name}.`)
    if (a.closed) throw new ConflictException(`The last day to add ${a.name} has passed.`)
    if (a.left === 0) throw new ConflictException(`${a.name} is full: every place was taken.`)
    const tripId = await this.tripId(slug)
    await this.prisma.balanceAdjustment
      .create({
        data: {
          tripId,
          guestId: g.id,
          kind: 'charge',
          amountCents: a.priceCents,
          reason: a.name,
          addOnId: a.id,
          createdByUserId: caller.userId,
        },
      })
      .catch((err: unknown) => {
        throw addOnRefusal(err, a.name, who) ?? err
      })
    await this.trips.sendAddOnPicked(
      tripId,
      {
        guestName: `${g.firstName} ${g.lastName}`.trim(),
        name: a.name,
        price: money(a.priceCents),
        tripName: trip.name,
      },
      webUrl()
    )
    return this.view(slug, caller)
  }

  /**
   * The red count for what the caller has to do: on each trip they run, what Trip Control's Actions lists; on each trip
   * they joined, a payment that is due now and not yet reported (one each).
   */
  async myActions(caller: Caller): Promise<MyActions> {
    const items: MyActions['items'] = []
    for (const [id, t] of await this.trips.actionCounts(caller))
      if (t.count > 0)
        items.push({
          href: `/organize/${id}/control`,
          name: t.name,
          count: t.count,
          as: 'organizer',
        })
    const joined = await this.prisma.guest.findMany({
      where: { OR: [{ userId: caller.userId }, { managedByUserId: caller.userId }] },
      select: { trip: { select: { slug: true } } },
    })
    // One each for the trips they're on or signed someone up for, counting the travelers they look after too.
    for (const slug of new Set(joined.map((j) => j.trip.slug))) {
      const view = await this.view(slug, caller).catch(() => null)
      if (!view) continue
      const { trip } = view
      const due = [view.me, ...view.managed].some(
        (g) => g !== null && g.terms !== null && payable(trip, g) && owed(g.terms).dueNow > 0
      )
      if (due) items.push({ href: `/t/${trip.slug}/join`, name: trip.name, count: 1, as: 'guest' })
    }
    return { total: items.reduce((n, i) => n + i.count, 0), items }
  }

  /**
   * The guest reports a payment they sent: how much, how (one of the trip's methods) and when, certifying it. Less than
   * is due now needs a note saying why. The organizer confirms what arrived. Someone who looks after other travelers
   * may send one payment for several of them, and themselves, with each one's share (issue #11): it is recorded as one
   * payment per traveler, each naming who sent it.
   */
  async reportPayment(slug: string, input: PaymentReport, caller: Caller): Promise<JoinView> {
    const { trip, me, managed } = await this.view(slug, caller)
    if (!me && managed.length === 0) throw new NotFoundException('Join the trip first')
    if (!trip.collectsPayments) throw new BadRequestException('This trip doesn’t collect payments.')
    const shares =
      input.forGuests ?? (me ? [{ guestId: me.id, amount: input.guestPaymentAmount }] : [])
    if (shares.length === 0) throw new BadRequestException('Say who this payment is for')
    if (shares.reduce((n, x) => n + x.amount, 0) !== input.guestPaymentAmount)
      throw new BadRequestException('The amounts for each person don’t add up to the payment')
    if (new Set(shares.map((x) => x.guestId)).size !== shares.length)
      throw new BadRequestException('Name each person once')
    const travelers = [me, ...managed].filter((g): g is MyGuest => g !== null)
    // The trip's ways to pay are the same for everyone on it; any traveler who may pay has them.
    const paymentMethods = travelers.find((g) => payable(trip, g))?.paymentMethods ?? []
    // A trip that lists no ways to pay says how in its note; the payment records that.
    const method: PaymentMethod | undefined =
      input.methodIndex === null
        ? paymentMethods.length === 0
          ? { kind: 'custom', label: 'As the note says', handle: '' }
          : undefined
        : paymentMethods[input.methodIndex]
    for (const share of shares) {
      const g = travelers.find((t) => t.id === share.guestId)
      if (!g)
        throw new BadRequestException(
          'You can pay only for yourself and the travelers you signed up'
        )
      const who = g === me ? 'You' : g.firstName
      if (!payable(trip, g))
        throw new BadRequestException(
          // A guest still waiting on a trip that filled has no spot to pay for (they're owed back what they sent).
          g.status === 'interested' && trip.maxGuests !== null && trip.spotsTaken >= trip.maxGuests
            ? 'Every spot on this trip is taken'
            : g === me
              ? 'You can pay once you’re accepted'
              : `${g.firstName} can’t be paid for yet`
        )
      if (!g.terms) throw new BadRequestException(`${who} hasn’t signed the trip agreement`)
      const { left, dueNow } = owed(g.terms)
      if (share.amount > left)
        throw new BadRequestException(
          g === me
            ? 'That’s more than what’s left to pay'
            : `That’s more than ${g.firstName} has left to pay`
        )
      if (share.amount < dueNow && !input.note)
        throw new BadRequestException('Say why it’s less than what’s due')
    }
    if (!method) throw new BadRequestException('Pick how you paid')
    // Who sent it, for the organizer, when it was for someone else: the payer's own name on the trip, or the name they
    // signed that traveler up with.
    const payer = me
      ? `${me.firstName} ${me.lastName}`
      : (managed.find((g) => g.id === shares[0].guestId)?.agreement?.typedName ?? '')
    const { id: tripId } = await runAsPublic(() =>
      this.prisma.trip.findUniqueOrThrow({ where: { slug }, select: { id: true } })
    )
    // Several travelers in one transfer: the organizer confirms it once.
    const transferId = shares.length > 1 ? randomUUID() : null
    await this.prisma.$transaction(async (tx) => {
      for (const share of shares)
        await tx.payment
          .create({
            data: {
              tripId,
              guestId: share.guestId,
              guestPaymentAmount: share.amount,
              method: paymentMethodLabel(method),
              methodKind: method.kind,
              sentOn: input.sentOn,
              note: input.note,
              paidByName: share.guestId === me?.id ? '' : payer,
              transferId,
            },
          })
          .catch((err: unknown) => {
            // Another report for the same guest landed first (payment_self_limits counts them one at a time).
            if (!/more_than_left/.test(String(err))) throw err
            const g = travelers.find((t) => t.id === share.guestId)
            throw new BadRequestException(
              g && g !== me
                ? `That’s more than ${g.firstName} has left to pay`
                : 'That’s more than what’s left to pay'
            )
          })
    })
    return this.view(slug, caller)
  }
}

/** Whether a guest may be paid for now: may see how to pay, no refund sent, and not waiting on a trip that filled. */
function payable(
  trip: { joinMode: string; maxGuests: number | null; spotsTaken: number },
  g: MyGuest
): boolean {
  if (!canPay(trip.joinMode, g) || g.refundSentAt || g.mustSign) return false
  return !(
    g.status === 'interested' &&
    trip.maxGuests !== null &&
    trip.spotsTaken >= trip.maxGuests
  )
}

/** The itinerary as guests get it (itineraryForGuests), its photos as signed links; null when there is none. */
async function guestItinerary(
  trip: Parameters<typeof itineraryOf>[0] & { startDate: string; endDate: string }
): Promise<TripItinerary | null> {
  const plan = itineraryForGuests(itineraryOf(trip), trip)
  return plan && { ...plan, days: await daysWithPhotoLinks(plan.days) }
}
