import type {
  AgreementSignature as SignatureRow,
  BalanceAdjustment as AdjustmentRow,
  Expense as ExpenseRow,
  ForwardedReceipt as ForwardedReceiptRow,
  PayerAddress as PayerAddressRow,
  Guest as GuestRow,
  GuestInvite as GiftRow,
  GiftNote as GiftNoteRow,
  Payment as PaymentRow,
  Room as RoomRow,
  Trip as TripRow,
} from '@prisma/client'
import { organizerTerms, termsOf } from '../join/agreement'
import { FROM_STRANGER } from '../receipts/place-receipt'
import { receiptsConfig, receiptsDomain, receiptsEmail } from '../receipts/receipts-config'
import {
  DEFAULT_TRIP_OPTIONS,
  giftShortName,
  organizerPartOf,
  ownPartOf,
  tripEnded,
  tripStarted,
  tripToday,
  type PublicAddOn,
  type TripAddOn,
  joiningClosed,
  closingTime,
  closingZone,
  paymentPlan,
  roomPrice,
  type BalanceAdjustment,
  type BedType,
  type ForwardedReceiptItem,
  type Guest,
  type GuestStatus,
  type JoinMode,
  type Expense,
  type OrganizerTrip,
  type Payment,
  type PaymentMethod,
  type PlannedPayment,
  type PublicTrip,
  type RefundPolicy,
  type SignedAgreement,
  type GiftNote,
  type TripGift,
  type TripHighlight,
  type TripKeyDate,
  type SharedRoomPlan,
  type TripOptions,
  type TripPhoto,
  type TripSection,
  type TripItinerary,
  type ItineraryDay,
  EMPTY_ITINERARY,
  itineraryForGuests,
  type TripReceipts,
  type TripSummary,
  offersWholeRoom,
  isLateKey,
} from './trip-types'

/** A vendor expense as its organizers see it: never the reminder marks. */
export const toExpense = (row: ExpenseRow): Expense => ({
  id: row.id,
  payee: row.payee,
  description: row.description,
  amountCents: row.amountCents,
  paidOn: row.paidOn,
  dueOn: row.dueOn,
  createdAt: row.createdAt.toISOString(),
})

type GuestWithAgreement = GuestRow & {
  agreement?: SignatureRow | null
  payments?: PaymentRow[]
  adjustments?: AdjustmentRow[]
}
type TripWithGuests = TripRow & {
  guests: GuestWithAgreement[]
  rooms?: RoomRow[]
  /** The forwarded receipts waiting for an organizer (status 'unmatched'), when the query asked for them. */
  forwardedReceipts?: ForwardedReceiptRow[]
  payerAddresses?: PayerAddressRow[]
  /** The questions nobody answered yet, when the query asked for them. */
  questions?: { id: string }[]
  /** The trip change requests still open, when the query asked for them (issue #82). */
  changeRequests?: { id: string }[]
  /** The vendor expenses still owed that have a due date, when the query asked for them (issue #116). */
  expenses?: ExpenseRow[]
  /** The gifts not cancelled, newest first, when the query asked for them (issue #124). */
  gifts?: (GiftRow & { notes?: GiftNoteRow[] })[]
  /** Who runs the trip, when the query asked: an organizer going on it counts as one only while still on this list. */
  members?: { userId: string }[]
  /** Sent reminders, when the query asked: the late payment ones say when each guest was last emailed about it. */
  reminderSends?: { guestId: string; key: string; sentAt?: Date }[]
}

/** When each guest last got a late payment email (isLateKey), by guest id. */
function lateEmailedAt(sends: TripWithGuests['reminderSends']): Record<string, string> {
  const out: Record<string, string> = {}
  for (const s of sends ?? []) {
    if (!s.sentAt || !isLateKey(s.key)) continue
    const at = s.sentAt.toISOString()
    if (!out[s.guestId] || at > out[s.guestId]) out[s.guestId] = at
  }
  return out
}

/** A gift link as the trip's organizers see it (issue #124). */
/** A note left for a gifted guest, as `caller` sees it. */
export const toGiftNote = (row: GiftNoteRow, callerUserId?: string): GiftNote => ({
  id: row.id,
  authorName: row.authorName,
  body: row.body,
  createdAt: row.createdAt.toISOString(),
  mine: !!callerUserId && row.authorUserId === callerUserId,
})

export const toTripGift = (
  row: GiftRow & { notes?: GiftNoteRow[] },
  callerUserId?: string
): TripGift => ({
  id: row.id,
  token: row.token,
  name: row.name,
  note: row.note,
  occasion: row.occasion as TripGift['occasion'],
  surprise: row.surprise,
  email: row.email,
  giverName: row.giverName,
  createdAt: row.createdAt.toISOString(),
  claimedAt: row.claimedAt?.toISOString() ?? null,
  guestId: row.guestId,
  notesOn: row.notesOn,
  notes: (row.notes ?? []).map((n) => toGiftNote(n, callerUserId)),
})

/** A trip's receipts address and the forwarded receipts waiting for an organizer. */
export function receiptsOf(
  row: Pick<TripRow, 'receiptsAddress'>,
  unmatched: ForwardedReceiptRow[] = [],
  senders: PayerAddressRow[] = []
): TripReceipts {
  return {
    address: row.receiptsAddress,
    email: receiptsEmail(row.receiptsAddress),
    domain: receiptsDomain(),
    on: !!receiptsConfig(),
    unmatched: unmatched
      .filter((r) => r.status === 'unmatched')
      .map((r): ForwardedReceiptItem => ({
        id: r.id,
        receivedAt: r.receivedAt.toISOString(),
        fromAddress: r.fromAddress,
        subject: r.subject,
        reason: r.reason ?? '',
        amountCents: r.amountCents,
        payerName: r.payerName,
        methodKind: r.methodKind as ForwardedReceiptItem['methodKind'],
        sentOn: r.sentOn,
        excerpt: r.excerpt,
        suggestedGuestId: r.suggestedGuestId,
        fromStranger: r.reason === FROM_STRANGER && !!r.fromAddress,
      })),
    senders: senders.map((p) => ({ id: p.id, guestId: p.guestId, address: p.address })),
  }
}

/** What the public page gets of a guest (public_trip_guests): a status, and a name only once approved. */
export type PublicGuestRow = { status: string; firstName: string | null; lastName: string | null }

const photos = (row: TripRow) => row.photos as unknown as TripPhoto[]

/** The organizer's sections as stored (issue #85); a trip saved before them has none. */
export const sectionsOf = (row: Pick<TripRow, 'sections'>): TripSection[] =>
  (row.sections as unknown as TripSection[] | null) ?? []

/** The trip's add-ons as stored (issue #14); a trip saved before them has none. */
export const addOnsOf = (row: Pick<TripRow, 'addOns'>): TripAddOn[] =>
  (row.addOns as unknown as TripAddOn[] | null) ?? []

/**
 * The add-ons guests may see (issue #14): none on a trip that doesn't collect payments or doesn't have the paid
 * feature, and for each how many places are left (never who took them) and whether its last day passed.
 */
export function publicAddOns(
  row: Pick<TripRow, 'addOns' | 'collectsPayments' | 'endDate' | 'timeZone'>,
  taken: Map<string, number>,
  now = new Date()
): PublicAddOn[] {
  if (!row.collectsPayments) return []
  const today = tripToday(row.timeZone, now)
  return addOnsOf(row).map((a) => ({
    id: a.id,
    name: a.name,
    priceCents: a.priceCents,
    lastDay: a.lastDay,
    left: a.limit === null ? null : Math.max(0, a.limit - (taken.get(a.id) ?? 0)),
    closed: today > (a.lastDay ?? row.endDate),
  }))
}

/**
 * Itinerary days as stored, rebuilt with their keys in one order: Postgres keeps JSON keys in its own order, and the
 * editor compares days as text to tell whether anything changed.
 */
export const itineraryDaysOf = (days: unknown): ItineraryDay[] =>
  ((days as ItineraryDay[] | null) ?? []).map((d) => ({
    title: d.title,
    plans: d.plans.map((p) => ({ time: p.time, text: p.text })),
    photos: d.photos.map((p) => ({ url: p.url, caption: p.caption })),
  }))

/** The trip's itinerary as stored (issue #174); a trip saved before it has none. */
export const itineraryOf = (row: Pick<TripRow, 'itinerary'>): TripItinerary => {
  const stored = row.itinerary as unknown as TripItinerary | null
  return stored
    ? { acceptedOnly: stored.acceptedOnly, days: itineraryDaysOf(stored.days) }
    : EMPTY_ITINERARY
}

/**
 * Every photo on the trip, its sections' and then its itinerary's after its own: what the export takes and deletion
 * erases.
 */
export const allPhotosOf = (
  row: Pick<TripRow, 'photos' | 'sections' | 'itinerary'>
): TripPhoto[] => [
  ...(row.photos as unknown as TripPhoto[]),
  ...sectionsOf(row).flatMap((s) => s.photos),
  ...itineraryOf(row).days.flatMap((d) => d.photos),
]

/**
 * The trip's options as stored, with a default for any the trip was saved without. A trip saved before the cost split
 * (issue #65) kept how its rooms were priced instead: rooms with their own prices price by room, and one price for
 * everyone is a price the organizer set.
 */
export const optionsOf = (row: Pick<TripRow, 'options'>): TripOptions => {
  const { roomPricing, ...stored } = (row.options ?? {}) as Partial<TripOptions> & {
    roomPricing?: string
  }
  return {
    ...DEFAULT_TRIP_OPTIONS,
    ...(roomPricing ? { costSplit: roomPricing === 'same' ? 'set' : 'room' } : {}),
    ...stored,
  }
}

/** "Jordan" + "Price" → "Jordan P.": enough for friends to recognise, not a full name on a public page. */
export function shortName(firstName: string, lastName: string): string {
  const initial = lastName.trim().charAt(0).toUpperCase()
  return initial ? `${firstName.trim()} ${initial}.` : firstName.trim()
}

/**
 * Nobody joins a sample trip on the live site (owner's decision, 2026-11-28): a visitor who signed would get real
 * reminders for a made-up trip. Dev keeps them joinable, for tours on the seed.
 */
export function sampleJoinOff(isSample: boolean): boolean {
  const env = process.env.RAILWAY_ENVIRONMENT_NAME ?? process.env.RAILWAY_ENVIRONMENT
  return isSample && env === 'production'
}

/**
 * The guest-facing view. Payment instructions and guest contact details never leave the API this way (a guest who
 * joined gets the instructions on their own join page, never here), and people not yet accepted are counted, never
 * named.
 */
export function toPublicTrip(
  row: TripRow & {
    guests: PublicGuestRow[]
    rooms?: RoomRow[]
    /** How many guests asked for each room (public_room_taken), never who. */
    roomTaken?: Map<string, number>
    /** Spots taken against the limit (public_spots_taken); approved guests when not given. */
    spotsTaken?: number
    /** Whether joining now goes on the waitlist (public_trip_waitlisting). */
    waitlisting?: boolean
    /** The trip's questions answered for everyone, in order. */
    faq?: { id: string; question: string; answer: string | null }[]
    /** The shared floor plan with nobody on it (public_room_plan), when the organizer shares it. */
    floorPlan?: SharedRoomPlan | null
    /** The names on gift links that hold a spot and aren't claimed yet (public_gift_names). */
    giftNames?: string[]
    /**
     * How many guests took each add-on (public_add_ons_taken), when the trip has the paid feature (issue #14); left
     * out, guests see no add-ons.
     */
    addOnTaken?: Map<string, number>
  }
): PublicTrip {
  const approved = row.guests.filter((g) => g.status === 'approved')
  const options = optionsOf(row)
  return {
    slug: row.slug,
    name: row.name,
    destination: row.destination,
    startDate: row.startDate,
    endDate: row.endDate,
    organizerName: row.organizerName,
    description: row.description,
    costPerPersonCents: row.costPerPersonCents,
    installmentCount: row.installmentCount,
    paymentPlan: planOf(row),
    photos: photos(row),
    // The link preview picture shows only what this page already does (name, dates, destination, host, cover).
    previewImage: row.previewImage ?? null,
    galleryTitle: row.galleryTitle,
    highlights: row.highlights as unknown as TripHighlight[],
    // The organizer's reminder settings stay off the guest's page, and so do dates only organizers see (issue #117).
    keyDates: (row.keyDates as unknown as TripKeyDate[])
      .filter((k) => !k.organizersOnly)
      .map((k) => ({ date: k.date, label: k.label })),
    // A section for accepted guests only never reaches the public page; they get it on their own (JoinView.sections).
    sections: sectionsOf(row).filter((s) => !s.acceptedOnly),
    // Likewise an itinerary for accepted guests only (JoinView.itinerary), and days past the trip's end never show.
    itinerary: itineraryOf(row).acceptedOnly ? null : itineraryForGuests(itineraryOf(row), row),
    // A spot a gift link holds counts as going: it's paid for, and taken as soon as they sign (issue #124).
    goingCount: row.spotsTaken ?? approved.length,
    spotsTaken: row.spotsTaken ?? approved.length,
    waitlisting: row.waitlisting ?? false,
    saveTheDate: row.saveTheDate,
    signupsClosed: tripStarted(row),
    ended: tripEnded(row),
    joinCloses: row.joinClosesAt ? closingTime(row.joinClosesAt, closingZone(row)) : null,
    joinClosed: joiningClosed(row),
    interestedCount: row.guests.filter((g) => g.status === 'interested').length,
    // Only when the organizer turns names on; picking rooms doesn't unlock them. Someone a gift holds a spot for is
    // going too, by the name on the gift, surprise or not (owner's decision, 2026-11-29).
    guestNames: row.showGuestNames
      ? [
          ...approved.map((g) => shortName(g.firstName ?? '', g.lastName ?? '')),
          ...(row.giftNames ?? []).map(giftShortName),
        ]
      : null,
    isSample: row.isSample,
    sampleJoinOff: sampleJoinOff(row.isSample),
    maxGuests: row.maxGuests,
    joinMode: row.joinMode as JoinMode,
    refundPolicy: row.refundPolicy as RefundPolicy,
    collectsPayments: row.collectsPayments,
    // Places left counts everyone who asked for the room; the organizer can move people.
    // Organizer-only options (vendor costs) stay off the guest's page.
    options: {
      roomChoice: options.roomChoice,
      roomRequired: options.roomRequired,
      signupNote: options.signupNote,
    },
    rooms: (options.roomChoice ? (row.rooms ?? []) : []).map((r) => ({
      id: r.id,
      name: r.name,
      beds: r.beds,
      bedTypes: r.bedTypes as BedType[],
      capacity: r.capacity,
      minPeople: r.minPeople,
      spotsLeft: Math.max(0, r.capacity - (row.roomTaken?.get(r.id) ?? 0)),
      priceCents: roomPrice(r, row.costPerPersonCents),
      paymentPlan: planOf({ ...row, costPerPersonCents: roomPrice(r, row.costPerPersonCents) }),
      // "Room to myself" is offered while nobody is in the room yet.
      wholeRoom:
        offersWholeRoom(r) && !row.roomTaken?.get(r.id)
          ? {
              extraCents: r.wholeRoomExtraCents!,
              paymentPlan: planOf({
                ...row,
                costPerPersonCents: roomPrice(r, row.costPerPersonCents) + r.wholeRoomExtraCents!,
              }),
            }
          : null,
    })),
    // The question and its answer only: never who asked (issue #13).
    faq: (row.faq ?? []).map((f) => ({ id: f.id, question: f.question, answer: f.answer ?? '' })),
    floorPlan: row.floorPlan ?? null,
    addOns: row.addOnTaken ? publicAddOns(row, row.addOnTaken) : [],
  }
}

export function toSignedAgreement(sig: SignatureRow): SignedAgreement {
  return {
    text: sig.text,
    textHash: sig.textHash,
    templateVersion: sig.templateVersion,
    typedName: sig.typedName,
    signedAt: sig.signedAt.toISOString(),
    ipAddress: sig.ipAddress,
    userAgent: sig.userAgent,
    addOns: (sig.addOns as unknown as { name: string; priceCents: number }[] | null) ?? [],
  }
}

export function toPayment(row: PaymentRow): Payment {
  return {
    id: row.id,
    guestPaymentAmount: row.guestPaymentAmount,
    receivedPaymentAmount: row.receivedPaymentAmount,
    method: row.method,
    methodKind: row.methodKind as Payment['methodKind'],
    sentOn: row.sentOn,
    note: row.note,
    status: row.status as Payment['status'],
    loggedBy: row.loggedBy as Payment['loggedBy'],
    paidByName: row.paidByName,
    transferId: row.transferId,
    reportedAt: row.reportedAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
  }
}

/** A guest's payments, oldest first. */
export const paymentsOf = (rows: PaymentRow[] | undefined): Payment[] =>
  [...(rows ?? [])].sort((a, b) => a.reportedAt.getTime() - b.reportedAt.getTime()).map(toPayment)

/** A guest's balance adjustments, removed ones too, oldest first. */
export const adjustmentsOf = (rows: AdjustmentRow[] | undefined): BalanceAdjustment[] =>
  [...(rows ?? [])]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((row) => ({
      id: row.id,
      kind: row.kind as BalanceAdjustment['kind'],
      amountCents: row.amountCents,
      reason: row.reason,
      createdAt: row.createdAt.toISOString(),
      removedAt: row.removedAt?.toISOString() ?? null,
      addOnId: row.addOnId ?? null,
    }))

/** The trip's payment plan at its price now: what the agreement quotes and a new signature keeps. */
export const planOf = (
  row: Pick<
    TripRow,
    | 'costPerPersonCents'
    | 'installmentCount'
    | 'firstPaymentCents'
    | 'paymentDueDates'
    | 'paymentShares'
  >
): PlannedPayment[] =>
  paymentPlan(
    row.costPerPersonCents,
    row.installmentCount,
    row.firstPaymentCents,
    row.paymentDueDates as unknown as string[],
    row.paymentShares as unknown as number[] | null
  )

export const paymentMethodsOf = (row: Pick<TripRow, 'paymentMethods'>): PaymentMethod[] =>
  (row.paymentMethods as unknown as PaymentMethod[] | null) ?? []

/**
 * `all` is every guest on the trip, to name who looks after this one: the guest with that account if they're on the
 * trip, otherwise the name they signed this traveler's agreement with.
 */
/** Whether someone runs the trip; with no member list asked for, everyone going as an organizer still counts. */
export const runsTripOf =
  (members: { userId: string }[] | undefined) =>
  (userId: string | null): boolean =>
    !members || (userId !== null && members.some((m) => m.userId === userId))

/**
 * A guest who took a spot with "I'm going too" (issue #53) is an organizer going only while they still run the trip.
 * Removed from its People screen, they keep their spot as a guest, and sign the trip agreement next (owner's
 * decisions, 2026-12-10).
 */
export function goingRole(
  row: {
    organizerGoingAt: Date | null
    userId: string | null
    status: string
    agreement?: unknown
  },
  runsTrip: (userId: string | null) => boolean
): { organizer: boolean; mustSign: boolean } {
  const going = Boolean(row.organizerGoingAt)
  const organizer = going && runsTrip(row.userId)
  return {
    organizer,
    mustSign: going && !organizer && !row.agreement && row.status === 'approved',
  }
}

function toGuest(
  row: GuestWithAgreement,
  all: GuestWithAgreement[],
  priceOfRoom: (roomId: string) => number | null,
  trip: { startDate: string; endDate: string; options: TripOptions; collectsPayments: boolean },
  runsTrip: (userId: string | null) => boolean
): Guest {
  const payments = paymentsOf(row.payments)
  const going = goingRole(row, runsTrip)
  // A trip that doesn't collect payments (issue #153) has no agreement, so nobody must sign one.
  const role = { ...going, mustSign: trip.collectsPayments && going.mustSign }
  const adjustments = adjustmentsOf(row.adjustments)
  const manager = row.managedByUserId
    ? all.find((g) => g.userId === row.managedByUserId)
    : undefined
  return {
    id: row.id,
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    phone: row.phone,
    status: row.status as GuestStatus,
    createdAt: row.createdAt.toISOString(),
    spotPaidAt: row.spotPaidAt?.toISOString() ?? null,
    refundSentAt: row.refundSentAt?.toISOString() ?? null,
    droppedOutAt: row.droppedOutAt?.toISOString() ?? null,
    dropOutRefundCents: row.dropOutRefundCents ?? null,
    waitlistedAt: row.waitlistedAt?.toISOString() ?? null,
    offeredAt: row.offeredAt?.toISOString() ?? null,
    payments,
    adjustments,
    roomId: row.roomId,
    wholeRoom: row.roomId !== null && row.wholeRoomId === row.roomId,
    roomNote: row.roomNote,
    // On a trip that doesn't collect payments (issue #153) nobody signs: joining stands in for it, and nobody owes.
    signedAt:
      row.agreement?.signedAt.toISOString() ??
      (trip.collectsPayments ? null : row.createdAt.toISOString()),
    terms: !trip.collectsPayments
      ? null
      : row.agreement
        ? termsOf(row.agreement, payments, adjustments)
        : row.organizerGoingAt
          ? role.organizer
            ? organizerTerms(
                trip,
                payments,
                adjustments,
                ownPartOf(trip.options),
                organizerPartOf(trip.options, row.roomId ? priceOfRoom(row.roomId) : null)
              )
            : // Until they sign, what they owe is the charges on their balance: no organizer's part.
              organizerTerms(trip, payments, adjustments)
          : null,
    organizer: role.organizer,
    mustSign: role.mustSign,
    hasAccount: row.userId !== null,
    emailProblem: (row.emailProblem as Guest['emailProblem']) ?? null,
    roomPriceDiffCents: roomPriceDiff(row, priceOfRoom),
    managedBy: row.managedByUserId
      ? {
          guestId: manager?.id ?? null,
          name: manager
            ? `${manager.firstName} ${manager.lastName}`
            : (row.agreement?.typedName ?? 'Someone else'),
        }
      : null,
  }
}

/**
 * What a signed guest's room costs beyond what they signed (issue #30), since it was last settled: zero with no room,
 * or when the room is gone or costs what they signed.
 */
function roomPriceDiff(
  row: GuestWithAgreement,
  priceOfRoom: (roomId: string) => number | null
): number {
  const price = row.roomId && row.agreement ? priceOfRoom(row.roomId) : null
  if (price === null) return 0
  return price - (row.roomPriceSettledCents ?? row.agreement!.priceCents)
}

/**
 * `waitlistBufferPercent` is the system setting (SystemSettings), handed along for Trip Control's waitlist; a trip with
 * its own (issue #141) uses that instead.
 */
export function toOrganizerTrip(
  row: TripWithGuests,
  waitlistBufferPercent: number,
  callerUserId?: string
): OrganizerTrip {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    destination: row.destination,
    startDate: row.startDate,
    endDate: row.endDate,
    organizerName: row.organizerName,
    description: row.description,
    costPerPersonCents: row.costPerPersonCents,
    installmentCount: row.installmentCount,
    paymentDueDates: row.paymentDueDates as unknown as string[],
    paymentReminderDays: row.paymentReminderDays,
    firstPaymentCents: row.firstPaymentCents,
    paymentShares: (row.paymentShares as unknown as number[] | null) ?? null,
    galleryTitle: row.galleryTitle,
    showGuestNames: row.showGuestNames,
    paymentMethods: paymentMethodsOf(row),
    paymentInstructions: row.paymentInstructions,
    published: row.published,
    photos: photos(row),
    highlights: row.highlights as unknown as TripHighlight[],
    keyDates: row.keyDates as unknown as TripKeyDate[],
    sections: sectionsOf(row),
    addOns: addOnsOf(row),
    itinerary: itineraryOf(row),
    maxGuests: row.maxGuests,
    joinMode: row.joinMode as JoinMode,
    refundPolicy: row.refundPolicy as RefundPolicy,
    collectsPayments: row.collectsPayments,
    options: optionsOf(row),
    saveTheDate: row.saveTheDate,
    timeZone: row.timeZone,
    joinClosesAt: row.joinClosesAt,
    joinClosesZone: row.joinClosesZone,
    guests: row.guests.map((g) =>
      toGuest(
        g,
        row.guests,
        (roomId) => {
          const room = row.rooms?.find((r) => r.id === roomId)
          return room ? roomPrice(room, row.costPerPersonCents) : null
        },
        { ...row, options: optionsOf(row) },
        runsTripOf(row.members)
      )
    ),
    receipts: receiptsOf(row, row.forwardedReceipts, row.payerAddresses),
    updatedAt: row.updatedAt.toISOString(),
    waitlistBufferPercent: optionsOf(row).waitlistBufferPercent ?? waitlistBufferPercent,
    defaultWaitlistBufferPercent: waitlistBufferPercent,
    questionsWaiting: row.questions?.length ?? 0,
    changeRequestsOpen: (row.changeRequests ?? []).map((r) => r.id),
    lateEmailedAt: lateEmailedAt(row.reminderSends),
    expensesDue: (row.expenses ?? []).map(toExpense),
    myGuestId: (callerUserId && row.guests.find((g) => g.userId === callerUserId)?.id) || null,
    gifts: (row.gifts ?? []).filter((g) => !g.cancelledAt).map((g) => toTripGift(g, callerUserId)),
  }
}

export function toTripSummary(row: TripRow): TripSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    destination: row.destination,
    startDate: row.startDate,
    endDate: row.endDate,
    published: row.published,
    coverUrl: photos(row)[0]?.url ?? null,
    isSample: row.isSample,
    ended: tripEnded(row),
  }
}

/** How long a deleted trip is kept, hidden, before it is erased for good (owner's decision, 2026-10-30). */
export const DELETED_KEPT_DAYS = 30

/** When a trip deleted at `deletedAt` is erased: an ISO time. */
export function eraseOn(deletedAt: Date): string {
  return new Date(deletedAt.getTime() + DELETED_KEPT_DAYS * 24 * 60 * 60 * 1000).toISOString()
}
