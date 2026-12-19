// Generated from packages/types/src/index.ts by `npm run sync:types`. Do not edit.

// Shared shapes between the API and the web app. Money is integer cents; calendar dates are 'YYYY-MM-DD'.

export const HIGHLIGHT_ICONS = [
  'home',
  'hotel',
  'beach',
  'plane',
  'ferry',
  'car',
  'food',
  'drink',
  'activity',
  'star',
] as const
export type HighlightIcon = (typeof HIGHLIGHT_ICONS)[number]

export interface TripHighlight {
  title: string
  detail: string
  icon: HighlightIcon
}

export interface TripPhoto {
  url: string
  caption: string
}

export interface TripKeyDate {
  date: string
  label: string
  /**
   * Email guests this many days before the date (0 is on the day), or no reminder when missing or null. The
   * organizer's settings: never on the public page.
   */
  remindDaysBefore?: number | null
  /**
   * Only the trip's owners and organizers see it (issue #117, a paid feature): never on the trip page, a guest's join
   * page or a guest's email, and its reminder goes to them instead of guests. Kept only when true.
   */
  organizersOnly?: boolean
  /**
   * For a date only organizers see: the day one of them pressed Mark done on it in Trip Control's Actions. Set only
   * there (the editor's saves keep it), and cleared by Undo.
   */
  doneOn?: string
}

/**
 * One of the organizer's own parts of the trip page (issue #85; owner's decisions, 2026-11-15): a title, some text and
 * photos, such as "Getting there". A plain block, never typed fields. `acceptedOnly` keeps it to accepted guests: it
 * never reaches the public page, only an accepted guest's own trip page (JoinView.sections).
 */
export interface TripSection {
  title: string
  body: string
  photos: TripPhoto[]
  acceptedOnly: boolean
}

/**
 * One plan on an itinerary day (issue #174): an optional time as the organizer writes it ("7 PM", "Morning") and a
 * line of text, which takes the same bold as the organizer's other text.
 */
export interface ItineraryPlan {
  time: string
  text: string
}

/** One day of an itinerary: its place (Day 1, Day 2) is its place in the list, never a date. */
export interface ItineraryDay {
  title: string
  plans: ItineraryPlan[]
  photos: TripPhoto[]
}

/**
 * A trip's day-by-day plan (issue #174; owner's decisions, 2026-12-18). Days are numbered, not dated, so a saved
 * itinerary lines up with any trip's dates: Day 1 is the trip's first day. Days past the trip's last day stay with the
 * organizer and never reach guests (itineraryForGuests). `acceptedOnly` works as on sections.
 */
export interface TripItinerary {
  acceptedOnly: boolean
  days: ItineraryDay[]
}

export const EMPTY_ITINERARY: TripItinerary = { acceptedOnly: false, days: [] }
export const MAX_ITINERARY_DAYS = 31
export const MAX_DAY_PLANS = 12
export const MAX_DAY_PHOTOS = 6

/** A day with nothing on it: no title, no plans, no photos. */
export const emptyDay = (d: ItineraryDay): boolean =>
  !d.title.trim() && d.plans.length === 0 && d.photos.length === 0

/** How many days a trip runs, its first and last included ('YYYY-MM-DD' dates). */
export function tripDayCount(startDate: string, endDate: string): number {
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)
  return Number.isFinite(ms) ? Math.max(1, Math.round(ms / 86_400_000) + 1) : 1
}

/** Day `n` (counted from 1) of a trip starting on `startDate`, as 'YYYY-MM-DD'. */
export function itineraryDate(startDate: string, n: number): string {
  const d = new Date(`${startDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n - 1)
  return d.toISOString().slice(0, 10)
}

/**
 * What guests get of an itinerary: only the trip's own days (a day past the trip's end stays with the organizer, owner's
 * decision 2026-12-18), without empty days at the end; null when nothing is left.
 */
export function itineraryForGuests(
  itinerary: TripItinerary,
  trip: { startDate: string; endDate: string }
): TripItinerary | null {
  const days = itinerary.days.slice(0, tripDayCount(trip.startDate, trip.endDate))
  while (days.length > 0 && emptyDay(days[days.length - 1])) days.pop()
  return days.length > 0 ? { acceptedOnly: itinerary.acceptedOnly, days } : null
}

/**
 * An itinerary an organizer saved to their own list (issue #174): it belongs to the person, never to a trip. Adding it
 * to a trip copies it, and sharing it gives the other organizer their own copy.
 */
export interface SavedItinerary {
  id: string
  title: string
  days: ItineraryDay[]
  /** Who shared it, by name, when it came from another organizer; null for one the person saved. */
  sharedByName: string | null
  /**
   * A managed copy (owner's decision, 2026-12-19): shared by another organizer, read-only here, and it follows their
   * changes until they stop sharing it. "Make my own copy" turns it into an ordinary one.
   */
  managed: boolean
  /** On one the person saved: the emails they shared it with as a managed copy, so they can stop sharing. */
  sharedWith: string[]
  createdAt: string
}

/** How an itinerary is shared: their own copy to change, or a managed copy that follows the sharer's changes. */
export interface ItineraryShareInput {
  email: string
  managed: boolean
}

/** What the trip editor sends to save the trip's itinerary to the organizer's list. */
export interface SavedItineraryInput {
  title: string
  days: ItineraryDay[]
}

export const MAX_TRIP_SECTIONS = 6

/**
 * Something extra a guest can add to their trip for a price (issue #14, a paid feature): "Boat day", $85. The organizer
 * lists them in the editor's Pricing step; a guest picks them when they sign or later on their join page, and each one
 * picked is a charge on their balance (a BalanceAdjustment with its addOnId), never part of the signed price.
 */
export interface TripAddOn {
  /** Made by the editor and kept through saves, so picks stay tied to it when its name or price changes. */
  id: string
  name: string
  priceCents: number
  /** At most this many guests can pick it; null for no limit. */
  limit: number | null
  /** The last day guests can pick it ('YYYY-MM-DD', on the trip's clock); null: until the trip's last day. */
  lastDay: string | null
}

export const MAX_ADD_ONS = 12

/** An add-on as guests see it: never who picked it, only how many places are left. */
export interface PublicAddOn {
  id: string
  name: string
  priceCents: number
  lastDay: string | null
  /** Places left under its limit, or null for no limit. */
  left: number | null
  /** Guests can't pick it any more: its last day passed, or the trip ended. */
  closed: boolean
}

/** A guest picking an add-on after signing (issue #14): for themselves or a traveler they look after. */
export interface AddOnPick {
  guestId: string
  addOnId: string
}
export const MAX_SECTION_PHOTOS = 6
/** Titles the editor offers to tap when adding a section; tapping one fills in only the title. */
export const SECTION_TITLE_IDEAS = [
  'Transportation',
  'Getting there',
  'What to pack',
  'The area',
] as const

/** Labels the editor offers to tap on a key date with no label yet; tapping one fills in only the label. None are
 * about money: payment dates live in the payment plan, and key dates show to everyone, gifted guests included. */
export const KEY_DATE_IDEAS = [
  'Flights booked by',
  'Theme reveal',
  'Packing list drops',
  'Passport check',
  'Wheels up',
  'Home sweet home',
] as const

/** The choices for a reminder, in days before its date. */
export const REMIND_DAYS = [0, 1, 3, 7, 14, 30] as const

/** How a trip takes its crew once guests have signed: the organizer accepts each one and then they pay
 * (accept_first), they pay and then the organizer accepts each one (pay_first), or they pay and confirming a payment
 * accepts them while spots are left (first_come). */
export type JoinMode = 'accept_first' | 'pay_first' | 'first_come'

/**
 * How refunds work when a guest drops out after they're accepted, as the trip agreement words it. Presets only, never
 * free text (owner's decision, 2026-10-26): 'spot_filled' gives money back only if the organizer fills the spot, as
 * much as the new guest pays; 'first_payment_kept' keeps the first payment and treats the rest as 'spot_filled'.
 */
export type RefundPolicy = 'spot_filled' | 'first_payment_kept'

/** What a guest sees on the public trip page. Never carries payment instructions or contact details. */
export interface PublicTrip {
  slug: string
  name: string
  destination: string
  startDate: string
  endDate: string
  organizerName: string
  description: string
  costPerPersonCents: number
  installmentCount: number
  /** The first photo is the cover; the rest fill the gallery. */
  photos: TripPhoto[]
  /**
   * The picture chat apps show when the trip page's link is shared, drawn when the trip is saved: a signed link, the
   * seed's /seed/ path, or null until the trip is next saved (the cover photo stands in).
   */
  previewImage: string | null
  galleryTitle: string
  highlights: TripHighlight[]
  keyDates: TripKeyDate[]
  /** The organizer's sections for everyone; ones for accepted guests only are never here. */
  sections: TripSection[]
  /** The itinerary's days within the trip's dates, or null when there is none or it is for accepted guests only. */
  itinerary: TripItinerary | null
  goingCount: number
  interestedCount: number
  /** Approved guests as "First L.", or null when the organizer hides names. */
  guestNames: string[] | null
  /** A demo trip from the seed, shown with a "Sample Trip" badge. */
  isSample: boolean
  /** A sample trip on the live site: "I want to join" explains it's a sample instead of opening the join page. */
  sampleJoinOff: boolean
  maxGuests: number | null
  joinMode: JoinMode
  /**
   * False for a trip that doesn't collect payments (issue #153): no price card, no payment plan, and guests join
   * without a trip agreement.
   */
  collectsPayments: boolean
  /** The payment plan the agreement quotes: each installment's amount and due date (terms, not anything private). */
  paymentPlan: PlannedPayment[]
  /** The trip agreement quotes it, so the join page needs it (terms, not anything private). */
  refundPolicy: RefundPolicy
  /** Rooms guests can ask for, with how many places are still open; empty unless room choice is on. */
  rooms: PublicRoom[]
  /** Room choice, whether a room is required, and the lines beside the sign-up button. */
  options: PublicTripOptions
  /** The trip's questions answered for everyone (issue #13), in the organizer's order: never who asked. */
  faq: FaqEntry[]
  /** Extras guests can pick for a price (issue #14); empty unless the trip has the paid feature and collects payments. */
  addOns: PublicAddOn[]
  /** Spots taken against maxGuests: accepted guests. */
  spotsTaken: number
  /** Save the date (issue #47): the page takes "I'm interested" instead of sign-ups, and nobody can sign yet. */
  saveTheDate: boolean
  /** Someone joining now goes on the waitlist: the trip is full (or, where guests pay first, enough people can pay). */
  waitlisting: boolean
  /** The trip has started on its own clock (issue #88): nobody new can sign up or say they're interested. */
  signupsClosed: boolean
  /** The trip's last day has passed on its own clock (issue #88). */
  ended: boolean
  /** When joining closes, as guests read it ("Fri, Mar 1 at 5:00 PM EST"), or null for no closing time (issue #182). */
  joinCloses: string | null
  /** That time has passed: someone joining now goes on the waitlist (issue #182). */
  joinClosed: boolean
  /**
   * The floor plan the organizer shared (owner's decision, 2026-11-28): rooms, beds and places with no names and nothing
   * about who sleeps where, so every place looks the same; null while it isn't shared. Accepted guests see the named
   * version instead (JoinView.floorPlan).
   */
  floorPlan: SharedRoomPlan | null
}

/** Joining, then accepted, or turned down by the organizer. */
export type GuestStatus = 'interested' | 'approved' | 'declined'

/** A person's part in running a trip (TripMember.role): the owner decides who else organizes it. */
export type TripRole = 'owner' | 'organizer'

/** Someone who runs a trip, as its People screen lists them (name and email from sign-in). */
export interface TripPerson {
  userId: string
  name: string
  email: string
  role: TripRole
}

/** Someone invited to run a trip who hasn't signed in yet: they join with this role when they do. */
export interface TripInvite {
  email: string
  role: TripRole
}

/** A trip's People screen: who runs it, and whether the viewer may change that (its owners, and the admin). */
export interface TripPeople {
  tripName: string
  isSample: boolean
  canManage: boolean
  people: TripPerson[]
  invites: TripInvite[]
}

/** Adding someone who runs the trip by email; someone who hasn't signed in yet is invited (TripInvite). */
export interface TripPersonInput {
  email: string
  role: TripRole
  /** Email them that they were added (the default); false on Undo, which puts back someone who was already told. */
  notify?: boolean
}

export interface Guest {
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string
  status: GuestStatus
  /** ISO times: joined; when confirmed payments first covered the first payment due (the spot is paid); refund sent. */
  createdAt: string
  spotPaidAt: string | null
  refundSentAt: string | null
  /**
   * An accepted guest who dropped out (owner's decision, 2026-12-06): when, and the refund the organizer says they sent
   * (whole cents, 0 when none yet). Both null unless they dropped out; they're turned down (declined) then.
   */
  droppedOutAt: string | null
  dropOutRefundCents: number | null
  /** When they joined onto the waitlist (the trip was full), and when an organizer offered them a spot. */
  waitlistedAt: string | null
  offeredAt: string | null
  /** Every payment they reported or the organizer logged, oldest first. */
  payments: Payment[]
  /** The credits and charges the organizer put on their balance, removed ones too, oldest first. */
  adjustments: BalanceAdjustment[]
  roomId: string | null
  /** They have their room to themselves: they paid the upgrade, and nobody else goes in it. */
  wholeRoom: boolean
  /** Who they'd like to share with, in their words. */
  roomNote: string
  /** When they signed the trip agreement, or null if they haven't (guests from before signing). */
  signedAt: string | null
  /**
   * The terms their signed agreement quoted, which their balance uses; null if unsigned. An organizer going on their own
   * trip signs nothing: theirs are a $0 price, so their balance is the charges an organizer adds.
   */
  terms: GuestTerms | null
  /** An organizer of the trip who said "I'm going too" (issue #53): accepted at once, with no trip agreement. */
  organizer: boolean
  /**
   * Took a spot as an organizer, then was removed from the trip's People screen: a guest now, who signs the trip
   * agreement next time they open the trip (owner's decision, 2026-12-10). Until then their balance is their charges.
   */
  mustSign: boolean
  /** Whether they have an account of their own (signed in to join, or took over a sign-up made for them). */
  hasAccount: boolean
  /**
   * Who signed them up and looks after them, when it wasn't them (a parent, a friend paying for a roommate): the guest
   * on this trip with that account, if they're on it, and the name to show. Null when they look after themselves.
   */
  managedBy: { guestId: string | null; name: string } | null
  /** Emails to them bounced, or they marked one as spam (Resend tells the API); null when nothing's wrong. */
  emailProblem: 'bounced' | 'complained' | null
  /**
   * What their room costs beyond the price they signed, not yet settled (issue #30): above zero their room costs
   * more, below zero less. The organizer settles it as a charge or credit, or leaves it; nothing changes on its own.
   */
  roomPriceDiffCents: number
}

/** What a guest's signed agreement holds them and the organizer to. Trip changes after signing never touch it. */
export interface GuestTerms {
  priceCents: number
  installmentCount: number
  startDate: string
  endDate: string
  refundTerms: string
  /** The first installment, which holds the spot: never more than the price with adjustments. */
  firstInstallmentCents: number
  /** What the organizer has confirmed arrived, in all. */
  paidCents: number
  /** Reported by the guest, waiting for the organizer. */
  pendingCents: number
  /** The organizer's adjustments that still count: charges less credits (below zero when credits are more). */
  adjustmentCents: number
  /**
   * What an organizer gave as a gift toward their spot (issue #124): it covers that much of the price, counted as money
   * the giver put in, not as money off the trip. 0 when nobody did.
   */
  giftCents: number
  /** Of the adjustments, the trip's add-ons they have (issue #14); missing on terms made before add-ons. */
  addOnCents?: number
  /** What is left to pay: the price, plus the adjustments, less the gift and the payments the organizer confirmed. */
  balanceCents: number
  /**
   * The payment plan they signed, one line per installment: its amount and, when the trip had set them, its due date.
   * Agreements signed before plans had dates have none.
   */
  schedule: PlannedPayment[]
}

/** One installment of a payment plan. Amounts add up to the price; credits and charges are apart from them. */
export interface PlannedPayment {
  dueOn: string | null
  amountCents: number
}

/**
 * A trip's payment plan for a price: `count` installments, the first `firstPaymentCents` when the organizer set one
 * (never more than the price) or an even share, the rest split evenly, each with its due date when the trip has them.
 * Shares are whole dollars, with what's left over on the last payment (owner's decision, 2026-10-29: nobody sends
 * $466.66). With `shares` (a custom plan, issue #65: one number per installment), each installment is its share of the
 * price; shares that add up to the price are the amounts themselves. The agreement quotes it and the signature keeps it.
 */
export function paymentPlan(
  priceCents: number,
  count: number,
  firstPaymentCents: number | null,
  dueDates: string[],
  shares: number[] | null = null
): PlannedPayment[] {
  const n = Math.max(1, Math.floor(count))
  const due = (i: number) => dueDates[i] ?? null
  if (n === 1) return [{ dueOn: due(0), amountCents: priceCents }]
  const dollars = (cents: number) => Math.floor(cents / 100) * 100
  const total = shares?.length === n ? shares.reduce((a, b) => a + b, 0) : 0
  if (shares && total > 0) {
    const amounts = shares.map((s) =>
      total === priceCents ? s : dollars((priceCents * s) / total)
    )
    const rest = priceCents - amounts.slice(0, -1).reduce((a, b) => a + b, 0)
    return amounts.map((a, i) => ({ dueOn: due(i), amountCents: i === n - 1 ? rest : a }))
  }
  const first = Math.min(priceCents, firstPaymentCents ?? dollars(priceCents / n))
  const each = dollars((priceCents - first) / (n - 1))
  return Array.from({ length: n }, (_, i) => ({
    dueOn: due(i),
    amountCents: i === 0 ? first : i === n - 1 ? priceCents - first - each * (n - 2) : each,
  }))
}

/**
 * A credit or charge the organizer put on a guest's balance by hand, with a reason (issue #17): "$50 off for driving
 * the van", "$40 for the extra night". Not a payment, and it never touches the signed price. Never edited: removing
 * it keeps it, marked removed, and it no longer counts.
 */
export interface BalanceAdjustment {
  id: string
  /** 'gift': an organizer covering the spot as a gift (issue #124); its reason says who from ("Gift from Simone"). */
  kind: 'credit' | 'charge' | 'gift'
  amountCents: number
  reason: string
  createdAt: string
  removedAt: string | null
  /** A charge for an add-on the guest picked (issue #14): its id on the trip; null for every other adjustment. */
  addOnId: string | null
}

/** The organizer adding a credit or charge to a guest's balance. */
export interface BalanceAdjustmentInput {
  kind: 'credit' | 'charge'
  amountCents: number
  reason: string
  /** Adding one of the trip's add-ons for the guest (issue #14): a charge at its price, with its name as the reason. */
  addOnId?: string
}

/** The add-ons a guest has now (picked and not taken off), by id. */
export const addOnIdsOf = (adjustments: BalanceAdjustment[]): string[] =>
  adjustments.filter((a) => a.addOnId && !a.removedAt).map((a) => a.addOnId!)

/** What a guest owes in all: their signed price with the adjustments that count, less a gift toward it. */
export const totalDueCents = (terms: GuestTerms): number =>
  terms.priceCents + terms.adjustmentCents - terms.giftCents

/**
 * A spot given as a gift with nothing left to pay but add-ons (issue #14; owner's decision, 2026-12-18): the guest sees
 * no payment steps and gets no payment emails; an add-on on their balance is the organizer's to collect outside the app.
 */
export const giftCovers = (terms: GuestTerms): boolean =>
  terms.giftCents > 0 && totalDueCents(terms) - (terms.addOnCents ?? 0) <= 0

/** Why a gift is given (issue #124): it sets the wrapping and the words the person who gets it sees. */
export type GiftOccasion = 'birthday' | 'celebration' | 'just_because'
export const GIFT_OCCASIONS: GiftOccasion[] = ['birthday', 'celebration', 'just_because']

/**
 * A spot an organizer gave someone as a gift (issue #124): a private link, used once. It holds a spot from the moment
 * it's made; whoever signs in through it and signs the agreement is accepted, with the spot's price covered.
 */
export interface TripGift {
  id: string
  /** The secret in the link, travel-hq.app/gift/<token>. */
  token: string
  /** Who it's for, by first name: it goes on the gift. */
  name: string
  /** The giver's note, shown when it's opened. */
  note: string
  occasion: GiftOccasion
  /** The text preview and the first screen show a wrapped gift, never the trip. */
  surprise: boolean
  /** Only someone signed in with this email can claim it; null for anyone with the link. */
  email: string | null
  /** The organizer who gave it, by first name. */
  giverName: string
  createdAt: string
  /** When it was claimed, and the guest who claimed it; null while it still holds a spot. */
  claimedAt: string | null
  guestId: string | null
  /** Accepted guests can leave notes for whoever it's for (owner's decision, 2026-12-06). */
  notesOn: boolean
  /** The notes they left, oldest first. */
  notes: GiftNote[]
}

/** A note an accepted guest, or one of the trip's organizers, left for the person a gift is for. */
export interface GiftNote {
  id: string
  /** Who wrote it, as their name showed then ("Jordan P."). */
  authorName: string
  body: string
  createdAt: string
  /** The signed-in person wrote it, so they can remove it. */
  mine: boolean
}

/** The notes on one gift, as a guest on the trip sees them. */
export interface GiftNotes {
  giftId: string
  /** Who it's for, as the giver typed it. */
  name: string
  giverName: string
  occasion: GiftOccasion
  /** The signed-in person is the one it's for: they read the notes and don't write one. */
  forYou: boolean
  /** The signed-in person may leave a note: accepted on the trip or one of its organizers, and it isn't theirs. */
  canWrite: boolean
  /** The signed-in person owns the trip, so they can remove any note (others remove only their own). */
  removeAny: boolean
  notes: GiftNote[]
}

/**
 * The gift the signed-in guest claimed on a trip (issue #147), for their gift video on the trip page: who it was for and
 * from, the occasion, the giver's note and the crew's notes. Nothing about money.
 */
export interface MyGift {
  name: string
  giverName: string
  occasion: GiftOccasion
  note: string
  notes: { authorName: string; body: string }[]
}

/** An organizer giving a spot as a gift. */
export interface GiftInput {
  name: string
  note: string
  occasion: GiftOccasion
  surprise: boolean
  email: string | null
  /** Let accepted guests leave notes for them (on unless turned off). */
  notesOn: boolean
}

/** A gift link as the person who opens it sees it, before signing in. Never the giver's email or anyone else's. */
export interface PublicGift {
  /** 'claimed': already used. 'closed': cancelled, or the trip no longer takes sign-ups. */
  status: 'open' | 'claimed' | 'closed'
  name: string
  giverName: string
  note: string
  occasion: GiftOccasion
  surprise: boolean
  /** It can be claimed only with one email (never shown here). */
  emailLocked: boolean
  /** The notes the trip's guests left for them, oldest first, while the gift is open. */
  notes: Omit<GiftNote, 'id' | 'mine'>[]
  trip: {
    slug: string
    name: string
    destination: string
    startDate: string
    endDate: string
    coverUrl: string | null
  }
}

/** Gift links that still hold a spot: made, not claimed. */
export const openGifts = (trip: Pick<OrganizerTrip, 'gifts'>): number =>
  trip.gifts.filter((g) => !g.claimedAt).length

/**
 * A guest's signed plan with its due dates: the ones their agreement quoted, or, when it quoted none, the trip's
 * current ones for the same number of payments (the rule reminders follow, so the page, the emails and the reminders
 * agree). The amounts are always the signed ones.
 */
export function datedSchedule(
  terms: GuestTerms,
  tripDueDates: (string | null)[]
): PlannedPayment[] {
  const signed = terms.schedule
  if (signed.every((p) => p.dueOn)) return signed
  return tripDueDates.length === signed.length && tripDueDates.every(Boolean)
    ? signed.map((p, i) => ({ ...p, dueOn: tripDueDates[i] }))
    : signed
}

/** The ways guests can pay an organizer that Travel HQ knows by name, and a free-form one ("Pay in person"). */
export const PAYMENT_METHOD_KINDS = [
  { kind: 'cashapp', name: 'Cash App', handle: '$cashtag or phone number' },
  { kind: 'zelle', name: 'Zelle', handle: 'Phone number or email' },
  { kind: 'venmo', name: 'Venmo', handle: '@username' },
  { kind: 'paypal', name: 'PayPal', handle: 'Phone number, email or @username' },
  { kind: 'applecash', name: 'Apple Cash', handle: 'Phone number or email' },
  {
    kind: 'custom',
    name: 'Something else',
    handle: 'How to pay, for example "Hand it to me at dinner"',
  },
] as const
export type PaymentMethodKind = (typeof PAYMENT_METHOD_KINDS)[number]['kind']

/** One way to pay the organizer, as they listed it on the trip. */
export interface PaymentMethod {
  kind: PaymentMethodKind
  /** For a custom method only: its name ("Pay in person"). */
  label: string
  /** The handle (a $cashtag, phone, email or @username), or for a custom method how to do it. */
  handle: string
  /**
   * Which payments of the plan this way is for, by number from 1 (issue #154): payments 1 and 2 to Kendra's Cash App,
   * 3 and 4 to the resort. Left out when it's for every payment, as on every trip before.
   */
  usedFor?: number[]
  /** What guests paying this way should know, shown under it: "Put your name in the memo." */
  note?: string
  /**
   * Who gets the money this way when it isn't the trip's organizer, like "Aruba Resort" (a paid feature,
   * split_payments). Each payment goes to one place, so all of its ways name the same payee. Left out for the
   * organizer.
   */
  payee?: string
}

/** Whether a way to pay is for payment `n` (from 1). */
export const usedForPayment = (m: PaymentMethod, n: number): boolean =>
  !m.usedFor || m.usedFor.includes(n)

/** Whether the trip sends different payments different ways (issue #154). */
export const splitsWaysToPay = (methods: PaymentMethod[]): boolean =>
  methods.some((m) => m.usedFor !== undefined)

/** Who gets payment `n` (from 1): someone else, like "Aruba Resort", or null for the trip's organizer. */
export const payeeFor = (methods: PaymentMethod[], n: number): string | null =>
  methods.find((m) => m.payee !== undefined && usedForPayment(m, n))?.payee ?? null

/**
 * The payment a guest pays next, by number from 1: the first one that what they paid and reported doesn't cover yet.
 * The last one when everything is covered.
 */
export function nextPaymentNumber(
  terms: Pick<GuestTerms, 'schedule' | 'paidCents' | 'pendingCents'>
): number {
  const counted = terms.paidCents + terms.pendingCents
  let sum = 0
  for (let i = 0; i < terms.schedule.length; i++) {
    sum += terms.schedule[i].amountCents
    if (counted < sum) return i + 1
  }
  return Math.max(1, terms.schedule.length)
}

/**
 * What a guest owes by installment `k` (from 1) of their plan: its first k amounts, less what they paid or reported.
 * The last installment asks for everything left, credits and charges included.
 */
export function owedBy(terms: GuestTerms, k: number): number {
  const total = totalDueCents(terms)
  const byThen =
    k >= terms.schedule.length
      ? total
      : Math.min(
          total,
          terms.schedule.slice(0, k).reduce((n, p) => n + p.amountCents, 0)
        )
  return Math.max(0, byThen - terms.paidCents - terms.pendingCents)
}

/**
 * A guest's due dates: the ones their agreement quoted, or the trip's current ones when they signed before plans had
 * dates (or their plan had none).
 */
export function dueDatesOf(g: Pick<Guest, 'terms'>, trip: { paymentDueDates: string[] }): string[] {
  const signed = g.terms?.schedule.map((p) => p.dueOn) ?? []
  return signed.length > 0 && signed.every((d): d is string => d !== null)
    ? signed
    : trip.paymentDueDates
}

/**
 * Whether a guest may see how to pay and report a payment: never once turned down, never while on the waitlist without
 * an offer, and on an accept-first trip only once accepted (a guest on the other two pays before the organizer decides).
 */
export const canPay = (
  joinMode: string,
  g: { status: string; waitlistedAt: Date | string | null; offeredAt: Date | string | null }
) =>
  g.status !== 'declined' &&
  (g.status === 'approved' || !g.waitlistedAt || Boolean(g.offeredAt)) &&
  (joinMode !== 'accept_first' || g.status === 'approved')

/**
 * Whether a guest gets payment reminders and nudges at all: signed (no signature, no nudges), not turned down, able to
 * pay, and not an organizer going on their own trip (the money is theirs to track, issue #53).
 */
export const getsPaymentNudges = (joinMode: string, g: Guest): boolean =>
  Boolean(g.terms) && !g.organizer && !g.mustSign && canPay(joinMode, g) && !giftCovers(g.terms!)

/** A way to pay's name without its handle: "Cash App", or a custom way's own name ("Aruba Resort"). */
export const paymentMethodName = (m: PaymentMethod): string =>
  m.kind === 'custom'
    ? m.label.trim() || 'Other'
    : (PAYMENT_METHOD_KINDS.find((k) => k.kind === m.kind)?.name ?? 'Other')

/** A payment method in one line: "Zelle · (555) 010-0199", "Pay in person · Hand it to me at dinner". */
export function paymentMethodLabel(m: PaymentMethod): string {
  const name =
    m.kind === 'custom'
      ? m.label.trim() || 'Other'
      : (PAYMENT_METHOD_KINDS.find((k) => k.kind === m.kind)?.name ?? 'Other')
  return m.handle.trim() ? `${name} · ${m.handle.trim()}` : name
}

/**
 * Which payment email a guest forwards to the trip's receipts address, named from the trip's own ways to pay:
 * "Cash App email", "Zelle email from your bank" (Zelle receipts come from the bank), "Cash App or Venmo email",
 * "Cash App or other payment email" beside a "Something else", and "payment email" when the trip names none.
 */
export function receiptToForward(methods: PaymentMethod[]): string {
  const named: string[] = [
    ...new Set(methods.filter((m) => m.kind !== 'custom').map((m) => m.kind)),
  ].map((kind) => PAYMENT_METHOD_KINDS.find((k) => k.kind === kind)?.name ?? 'Other')
  if (named.length === 0) return 'payment email'
  if (methods.some((m) => m.kind === 'custom')) named.push('other payment')
  else if (named.length === 1 && named[0] === 'Zelle') return 'Zelle email from your bank'
  const names =
    named.length === 1 ? named[0] : `${named.slice(0, -1).join(', ')} or ${named[named.length - 1]}`
  return `${names} email`
}

/** One payment a guest sent the organizer, for any installment. Amounts are whole cents. */
export interface Payment {
  id: string
  /** What the guest says they sent. */
  guestPaymentAmount: number
  /** What the organizer confirmed arrived; null until they do. */
  receivedPaymentAmount: number | null
  /** How it was paid, as picked ("Zelle · (555) 010-0199"). */
  method: string
  methodKind: PaymentMethodKind | 'other'
  /** 'YYYY-MM-DD', the day the guest says they sent it. */
  sentOn: string
  /** Why it was less than due, in the guest's words. */
  note: string
  status: 'reported' | 'confirmed' | 'not_received' | 'refunded'
  /** 'email': read from a receipt someone forwarded to the trip's receipts address; still the guest's word. */
  loggedBy: 'guest' | 'organizer' | 'email'
  /** Who sent it, by name, when someone paid for this traveler; '' when the traveler reported it themselves. */
  paidByName: string
  /** One transfer for several travelers: their payments share this and are decided together. Null for one person. */
  transferId: string | null
  reportedAt: string
  decidedAt: string | null
  /** With 'not_received': why it didn't arrive, in the organizer's words; '' when they gave none. The guest sees it. */
  decisionNote: string
}

/** A guest reporting a payment from their join page. */
export interface PaymentReport {
  guestPaymentAmount: number
  /** Which of the trip's payment methods, by position; null when the trip lists none (its note says how). */
  methodIndex: number | null
  sentOn: string
  /** Required when the amount is less than due now. */
  note: string
  /** "I sent this payment": the guest certifies it. */
  certified: boolean
  /**
   * Who one payment covers, when it covers more than the payer (themselves and the travelers they look after), with
   * each one's share. The shares add up to `guestPaymentAmount`. Left out, it is all for the payer.
   */
  forGuests?: { guestId: string; amount: number }[]
}

/** The organizer's decision on a reported payment: it arrived (with how much), it didn't, or undo the decision. */
export interface PaymentDecision {
  status: 'confirmed' | 'not_received' | 'reported'
  /** With confirmed: what arrived. Left out, it is what the guest said they sent. */
  receivedPaymentAmount?: number
  /** With confirmed, on a transfer for several travelers: what arrived for each, by payment. Left out, as reported. */
  shares?: { paymentId: string; receivedPaymentAmount: number }[]
  /** With not_received: why, optional, at most 200 characters. The guest is emailed it a minute later. */
  note?: string
}

/** The organizer logging a payment handed over in person: it is confirmed as it is logged. */
export interface PaymentLog {
  receivedPaymentAmount: number
  method: string
  sentOn: string
  note: string
}

/**
 * Money the organizer pays out for the trip (the house, the resort, a chef), recorded only: Travel HQ never moves it.
 * Paid once it has a paid date; until then it is still owed, by its due date if it has one. Organizers only.
 */
export interface Expense {
  id: string
  /** Who gets paid ("Seaside Rentals"). */
  payee: string
  /** What it's for ("House deposit"). */
  description: string
  amountCents: number
  /** 'YYYY-MM-DD', the day it was paid; null while it is still owed. */
  paidOn: string | null
  /** 'YYYY-MM-DD', when it is due; optional. */
  dueOn: string | null
  createdAt: string
}

/** What the organizer types to add or change an expense. */
export type ExpenseInput = Pick<
  Expense,
  'payee' | 'description' | 'amountCents' | 'paidOn' | 'dueOn'
>

/** A signed agreement, as the guest who signed it and the trip's organizers see it. */
export interface SignedAgreement {
  text: string
  /** SHA-256 of the text, hex. */
  textHash: string
  templateVersion: string
  typedName: string
  signedAt: string
  ipAddress: string
  userAgent: string
  /** The add-ons they picked as they signed (issue #14), at the prices shown; empty when none. */
  addOns: { name: string; priceCents: number }[]
}

/** One line of a guest's history in Trip Control, oldest first. The database writes these; nobody edits them. */
export interface GuestEvent {
  at: string
  kind:
    | 'joined'
    | 'waitlisted'
    | 'offered'
    | 'offer_withdrawn'
    | 'signed'
    | 'said_paid'
    | 'payment_confirmed'
    | 'payment_not_received'
    | 'payment_undone'
    | 'accepted'
    | 'turned_down'
    | 'put_back'
    | 'refund_sent'
    | 'refund_undone'
    | 'dropped_out'
    | 'drop_out_refund_changed'
    | 'room_changed'
    | 'contact_changed'
    | 'credit_added'
    | 'charge_added'
    | 'credit_removed'
    | 'charge_removed'
    | 'gift_added'
    | 'gift_removed'
  /** Who did it: the guest, one of the trip's organizers, or Travel HQ itself (a sample trip's setup). */
  actor: 'guest' | 'organizer' | 'system'
  /** For room_changed: the rooms' names, null for no room or a room since removed. */
  fromRoom: string | null
  toRoom: string | null
  /** For contact_changed: which details changed, never their values. */
  fields: ('name' | 'email' | 'phone')[]
  /**
   * For the payment kinds: what the guest said they sent, or with payment_confirmed what arrived (whole cents). For the
   * adjustment kinds, the adjustment's amount. For dropped_out and drop_out_refund_changed, the refund.
   */
  amount: number | null
  /** For the adjustment kinds: the organizer's reason, and the organizer's name. */
  reason: string | null
  byName: string | null
  /** For charge_added and charge_removed: the charge is an add-on (issue #14), and `reason` is its name. */
  addOn: boolean
}

/**
 * One line of the trip log in Trip Control, newest first: a join refused because the email is already on the trip
 * (what was typed, from where, and whether it hit the limit of three every ten minutes), the admin seating
 * themselves on or opening the trip, or a line of a guest's history.
 */
export type TripLogEntry =
  | {
      kind: 'email_refused'
      at: string
      name: string
      email: string
      phone: string
      ipAddress: string
      userAgent: string
      blocked: boolean
    }
  | {
      /** A change to who runs the trip (an owner's or the admin's), or the admin opening it. */
      kind: 'people'
      at: string
      action: 'insert' | 'update' | 'delete' | 'open'
      /** The admin did it: the log says "An admin", not their name. */
      byAdmin: boolean
      actorName: string
      subjectName: string
      /** They changed their own place (stepped down, or the admin added itself). */
      self: boolean
      role: TripRole | null
      oldRole: TripRole | null
    }
  | { kind: 'guest'; at: string; guestId: string; guestName: string; event: GuestEvent }
  | {
      /**
       * A question on the trip page (issue #13): asked by someone, answered (for everyone or the asker only), or added
       * by an organizer. Kept with the question, so one deleted leaves the log too.
       */
      kind: 'question'
      at: string
      action: 'asked' | 'answered' | 'added'
      /** Who asked, or who answered or added it. */
      name: string
      askerName: string | null
      question: string
      status: QuestionStatus
    }
  | {
      /** A guest's trip change request (issue #82): asked, or closed as done or not possible. */
      kind: 'change_request'
      at: string
      action: 'asked' | 'done' | 'declined'
      /** Who asked, or who closed it. */
      name: string
      guestName: string
      request: string
    }
  | {
      /**
       * Something an organizer changed (owner's decision, 2026-11-01): so each owner sees what the others did. Each
       * save is one line; the trip log shows one person's editor saves close together as one.
       */
      kind: 'change'
      at: string
      /** The admin did it: the log says "An admin", not their name. */
      byAdmin: boolean
      actorName: string
      change: TripChange
    }

/** The parts of a trip the editor saves, as the trip log names them. */
export type TripChangeField =
  | 'name'
  | 'dates'
  | 'price'
  | 'spots'
  | 'joinMode'
  | 'refundPolicy'
  | 'paymentPlan'
  | 'published'
  | 'link'
  | 'destination'
  | 'host'
  | 'description'
  | 'photos'
  | 'photoTitle'
  | 'highlights'
  | 'keyDates'
  | 'sections'
  | 'itinerary'
  | 'guestNames'
  | 'paymentMethods'
  | 'paymentInstructions'
  | 'reminders'
  | 'saveTheDate'
  | 'collectsPayments'
  | 'timeZone'
  | 'joinClosesAt'
  | 'roomChoice'
  | 'signupNote'
  | 'vendorCosts'
  /** Older log lines only: how rooms were priced before the cost split replaced it (issue #65). */
  | 'roomPricing'
  | 'costSplit'
  | 'ownPart'
  | 'confirmReceipts'
  | 'waitlistBuffer'
  | 'lateNudges'
  | 'addOns'
  | 'joinNudges'

/** One part of the trip that changed, with what it said before and after in plain words when that is short. */
export interface TripFieldChange {
  field: TripChangeField
  from?: string
  to?: string
}

/**
 * What one organizer action changed, written in plain words when it happened, so a line reads the same after later
 * edits. Never shown to guests.
 */
export type TripChange =
  | { what: 'trip'; fields: TripFieldChange[] }
  | {
      what: 'rooms'
      added: string[]
      removed: string[]
      renamed: { from: string; to: string }[]
      prices: { room: string; from: string; to: string }[]
      /** Beds, sizes or the order changed too. */
      other: boolean
    }
  | { what: 'announcement'; action: 'posted' | 'deleted'; text: string }
  | { what: 'invite'; action: 'sent' | 'role' | 'cancelled'; email: string; role: TripRole }
  | { what: 'expense'; action: 'added' | 'changed' | 'removed'; payee: string; amount: string }
  | { what: 'interest_removed'; name: string }
  /** A guest added by mistake, removed from the trip (issue #131); their own history goes with them. */
  | { what: 'guest_removed'; name: string; giftReopened: boolean }
  | { what: 'signups_opened'; emailed: number }
  | { what: 'question'; action: 'edited' | 'deleted'; question: string }
  | {
      what: 'request'
      action:
        | 'sent'
        | 'scheduled'
        | 'sent_on_schedule'
        | 'unscheduled'
        | 'edited'
        | 'closed'
        | 'reopened'
        | 'reminded'
        | 'downloaded'
        | 'answered_for'
        | 'answers_deleted'
      title: string
      /** Who it was answered for ('answered_for'), or how many were reminded ('reminded'). */
      name?: string
      count?: number
    }
  | { what: 'trip_deleted' }
  | { what: 'trip_restored' }
  /** The room planner applied (issue #93): who moved, by name. */
  | { what: 'rooms_applied'; moved: string[]; grown?: { room: string; from: number; to: number }[] }
  /**
   * A note for the person a gift is for (owner's decision, 2026-12-10), written by the database as it's written or
   * deleted: who wrote it ("Kizzy P."), whether the person deleting it was its author, whom it's for, and its words.
   */
  | {
      what: 'gift_note'
      action: 'wrote' | 'deleted'
      author: string
      own: boolean
      for: string
      text: string
    }

/** The editable fields of a trip. Saving replaces the photo, highlight and key date lists whole. */
/**
 * Trip settings that only change what the pages show, kept together in one field (Trip.options) so a new one needs
 * no database change. A setting the database must enforce (the join mode) stays its own column.
 */
export interface TripOptions {
  /** Guests pick a room when they sign up, from the trip's rooms. */
  roomChoice: boolean
  /** With roomChoice: a guest can't sign up without picking a room. */
  roomRequired: boolean
  /** A few lines guests read beside the sign-up button. */
  signupNote: string
  /** Trip Financials tracks what the organizer pays vendors (issue #16). Organizer-only: never on a guest's page. */
  vendorCosts: boolean
  /**
   * How the trip splits its cost (issue #65; owner's decisions, 2026-11-01): the vendor costs split evenly among the
   * guests, a price per person on each room, or a price the organizer types. Organizer-only.
   */
  costSplit: CostSplit
  /** With an even split or price by room: what the organizer puts in themselves, off the top of the cost. Organizer-only. */
  ownPartCents: number
  /** With an even split: how many guests share the rest; null for the guest limit (less the organizer's spot). */
  splitGuests: number | null
  /**
   * A guest's forwarded receipt that names its guest is confirmed as it arrives; off, it waits in Actions for the
   * organizer to confirm (owner's decision, 2026-10-29: it's about how much the organizer trusts the crew). An
   * organizer's own forward is always confirmed. Organizer-only.
   */
  confirmReceipts: boolean
  /**
   * The trip's own waitlist buffer (issue #141): a percent, 0 to 100, that replaces System Settings' for this trip;
   * null uses System Settings'. Set by the trip's owners in Trip Control's Danger zone, never by the editor.
   * Organizer-only.
   */
  waitlistBufferPercent: number | null
  /**
   * Late nudges (issue #170): a guest who still owes after a due date gets an email a day later and a week later.
   * Off for trips made before it existed; the editor turns it on for new ones. Organizer-only.
   */
  lateNudges: boolean
  /**
   * Join nudges (issue #176): someone who signed in on the join page and never finished joining gets an email 2 days
   * later and again a week later, never while the trip is full, unpublished or started, and never someone holding a
   * gift they haven't claimed. Off for trips made before it existed; the editor turns it on for new ones. Organizer-only.
   */
  joinNudges: boolean
}

export type CostSplit = 'even' | 'room' | 'set'

/** What the organizer puts in themselves: an even split or price by room (issue #65); "I know the price" has none. */
export const ownPartOf = (options: Pick<TripOptions, 'costSplit' | 'ownPartCents'>) =>
  options.costSplit === 'even' || options.costSplit === 'room' ? options.ownPartCents : 0

/**
 * An organizer going on their own trip (issue #53): their share. On a trip priced by room, once they're in a room, it's
 * that room's price per person (owner's decision, 2026-11-28); otherwise it's what they put in. What they put in
 * ("You put in", ownPartOf) always counts as paid toward it, so it can be more than their share.
 */
export const organizerPartOf = (
  options: Pick<TripOptions, 'costSplit' | 'ownPartCents'>,
  roomPriceCents: number | null
) => (options.costSplit === 'room' && roomPriceCents !== null ? roomPriceCents : ownPartOf(options))

export const DEFAULT_TRIP_OPTIONS: TripOptions = {
  roomChoice: false,
  roomRequired: false,
  signupNote: '',
  vendorCosts: false,
  costSplit: 'even',
  ownPartCents: 0,
  splitGuests: null,
  confirmReceipts: false,
  waitlistBufferPercent: null,
  lateNudges: false,
  joinNudges: false,
}

/** The options a guest's page sees: the organizer-only ones left out. */
export type PublicTripOptions = Omit<
  TripOptions,
  | 'vendorCosts'
  | 'costSplit'
  | 'ownPartCents'
  | 'splitGuests'
  | 'confirmReceipts'
  | 'waitlistBufferPercent'
  | 'lateNudges'
  | 'joinNudges'
>

export interface TripInput {
  name: string
  destination: string
  startDate: string
  endDate: string
  organizerName: string
  description: string
  costPerPersonCents: number
  installmentCount: number
  /**
   * When each installment is due ('YYYY-MM-DD', one per installment, in order), or empty when the organizer hasn't
   * set them. Payment reminders go out from these.
   */
  paymentDueDates: string[]
  /** Email guests who still owe this many days before each due date (REMIND_DAYS), or null for no payment reminders. */
  paymentReminderDays: number | null
  /** The first payment, which holds the spot, when the organizer sets it; null splits the price evenly. */
  firstPaymentCents: number | null
  /**
   * A custom plan (issue #65): each installment's share of the price, one per installment, or null. Dollars in cents
   * when every guest pays one price (they add up to it), hundredths of a percent when rooms are priced apart.
   */
  paymentShares: number[] | null
  galleryTitle: string
  showGuestNames: boolean
  /** How guests can pay the organizer; a guest picks one when they report a payment. */
  paymentMethods: PaymentMethod[]
  /** Anything else about paying, beside the methods. */
  paymentInstructions: string
  published: boolean
  photos: TripPhoto[]
  highlights: TripHighlight[]
  keyDates: TripKeyDate[]
  /** The organizer's own sections, in order (issue #85). Their photos count toward MAX_TRIP_PHOTOS with the trip's. */
  sections: TripSection[]
  /** Extras guests can add for a price, in order (issue #14, a paid feature). */
  addOns: TripAddOn[]
  /** The day-by-day plan (issue #174), every day the organizer wrote, even ones past the trip's end. */
  itinerary: TripItinerary
  /** The most guests the trip takes; null for no limit. */
  maxGuests: number | null
  joinMode: JoinMode
  refundPolicy: RefundPolicy
  /**
   * Whether guests pay through the trip (issue #153; owner's decisions, 2026-12-07). False: no Pricing or Payments
   * steps, nothing about money anywhere, guests join without a trip agreement, and joinMode is never 'pay_first'.
   * Fixed once a guest has joined.
   */
  collectsPayments: boolean
  options: TripOptions
  /**
   * Save the date (issue #47; owner's decisions, 2026-10-31): the trip page shows "I'm interested" instead of "I want to
   * join", and nobody can sign. Turning it off opens sign-ups.
   */
  saveTheDate: boolean
  /**
   * The trip's own clock, as an IANA time zone ("America/New_York"): sign-ups close at midnight there on the first day
   * (issue #88; owner's decision, 2026-11-15).
   */
  timeZone: string
  /**
   * When joining closes (issue #182; owner's decisions, 2026-12-18), on the trip's own clock: 'YYYY-MM-DDTHH:MM', or
   * null for none. After it, someone joining goes on the waitlist (trip_waitlisting); guests already on the trip keep
   * their spot, and gift links still work. Moving or clearing it reopens joining.
   */
  joinClosesAt: string | null
  /**
   * The time zone joinClosesAt is on, which the organizer picks beside it (owner's decision, 2026-12-18): the crew may
   * live somewhere other than where the trip goes. Null for the trip's own timeZone.
   */
  joinClosesZone: string | null
}

export interface OrganizerTrip extends TripInput {
  id: string
  slug: string
  guests: Guest[]
  /** The trip's address for forwarded receipts, and the ones waiting for an organizer to match. */
  receipts: TripReceipts
  /**
   * The waitlist buffer this trip uses: its own (options.waitlistBufferPercent) or else System Settings', so Trip
   * Control can tell when a spot opened as the database does.
   */
  waitlistBufferPercent: number
  /** System Settings' waitlist buffer, what the trip uses when it has none of its own (issue #141). */
  defaultWaitlistBufferPercent: number
  /** When each guest last got a late payment email, Nudge or scheduled, by guest id (ISO time). */
  lateEmailedAt?: Record<string, string>
  /** Guests' questions nobody has answered yet (issue #13): each is one of Trip Control's Actions. */
  questionsWaiting: number
  /** The ids of guests' trip change requests still open (issue #82): each is one of Trip Control's Actions. */
  changeRequestsOpen: string[]
  /**
   * The trip's vendor expenses still owed that have a due date (issue #116), soonest first. One due within
   * VENDOR_REMINDER_DAYS, or overdue, is one of Trip Control's Actions (vendorPaymentsDue).
   */
  expensesDue: Expense[]
  /** The guest row of the organizer looking at Trip Control, if they're on the trip (issue #53). */
  myGuestId: string | null
  /** The spots given as gifts (issue #124), newest first: open ones hold a spot until they're claimed. */
  gifts: TripGift[]
  updatedAt: string
}

export interface TripSummary {
  id: string
  slug: string
  name: string
  destination: string
  startDate: string
  endDate: string
  published: boolean
  coverUrl: string | null
  isSample: boolean
  /** The trip's last day has passed on its own clock (issue #88): Your trips lists it under Past trips. */
  ended: boolean
}

/**
 * The signed-in person's place on a trip Your trips lists: they run it (owner, organizer), or they joined it as a guest
 * (going, pending acceptance, on the waitlist), or they signed up someone else and aren't going themselves.
 */
export type MyTripPlace = TripRole | 'going' | 'pending' | 'waitlist' | 'signed_up_others'

/** A trip with no time zone of its own counts on this clock. */
export const DEFAULT_TIME_ZONE = 'America/New_York'

/** Whether `timeZone` is a time zone this runtime knows. */
export function knownTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

/** Today ('YYYY-MM-DD') on the trip's own clock (issue #88). */
export function tripToday(timeZone: string, now = new Date()): string {
  const zone = knownTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE
  // en-CA writes a date as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** The trip's first day has come on its own clock: sign-ups are closed for good (owner's decision, 2026-11-15). */
export const tripStarted = (
  trip: { startDate: string; timeZone: string },
  now = new Date()
): boolean => tripToday(trip.timeZone, now) >= trip.startDate

/** The trip's last day has passed on its own clock. */
export const tripEnded = (trip: { endDate: string; timeZone: string }, now = new Date()): boolean =>
  tripToday(trip.timeZone, now) > trip.endDate

/** Now on the trip's own clock, as 'YYYY-MM-DDTHH:MM' (issue #182). */
export function tripNow(timeZone: string, now = new Date()): string {
  const zone = knownTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

/** The organizer's closing time has come (issue #182): someone joining now goes on the waitlist. */
export const joiningClosed = (trip: ClosingTrip, now = new Date()): boolean =>
  !!trip.joinClosesAt && tripNow(closingZone(trip), now) >= trip.joinClosesAt

/** What says when joining closes: the time, the zone the organizer picked for it, and the trip's own. */
export type ClosingTrip = {
  joinClosesAt?: string | null
  joinClosesZone?: string | null
  timeZone: string
}

/** The zone the closing time is on: the organizer's pick, or the trip's own (issue #182). */
export const closingZone = (trip: ClosingTrip): string => trip.joinClosesZone || trip.timeZone

/** How many days before joining closes the Interested list is reminded (issue #182; owner's decision, 2026-12-18). */
export const JOIN_CLOSE_REMINDER_DAYS = 3

/** "Fri, Mar 1 at 5:00 PM EST": a closing time ('YYYY-MM-DDTHH:MM', on the trip's clock) as guests read it. */
export function closingTime(at: string, timeZone: string): string {
  const d = new Date(`${at}:00Z`)
  const date = d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
  const time = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  })
  // The zone's short name ("EST") near that moment; close enough, since it only changes at a clock change.
  const zone = knownTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' })
      .formatToParts(d)
      .find((p) => p.type === 'timeZoneName')?.value ?? ''
  return `${date} at ${time}${name ? ` ${name}` : ''}`
}

/** Photos on a trip, its sections' photos included (owner's decision, 2026-11-15, up from 15). */
export const MAX_TRIP_PHOTOS = 50

// The contact form (POST /api/contact). `?topic=` on /contact prefills one of these.
export const CONTACT_TOPICS = [
  'question',
  'trip-help',
  'app-problem',
  'privacy',
  'feature',
  'feedback',
] as const
export type ContactTopic = (typeof CONTACT_TOPICS)[number]
export const CONTACT_TOPIC_LABELS: Record<ContactTopic, string> = {
  question: 'A question about Travel HQ',
  'trip-help': 'Help with a trip',
  'app-problem': 'App Problem / Navigation Issue',
  privacy: 'Privacy or my data',
  feature: 'Request a feature',
  feedback: 'Other feedback',
}

/** The public early access form on the limited preview page. `website` is the honeypot, as on the contact form. */
export interface EarlyAccessInput {
  name: string
  email: string
  note: string
  website?: string
}

export interface ContactInput {
  name: string
  email: string
  topic: ContactTopic
  message: string
  /** Honeypot: hidden from people, so only a bot fills it in. */
  website?: string
}

/** A room or sleeping space on a trip: who fits it, and its price when the trip prices by room. */
export interface TripRoom {
  /** Set once saved; keep it when editing so guests' choices stay attached. */
  id?: string
  name: string
  /** What's in it, like "King, private bath". */
  beds: string
  capacity: number
  /** The beds, in order, for the room's picture. */
  bedTypes: BedType[]
  /** The fewest people the room is priced for; fewer than this pay for the empty places too. */
  minPeople: number
  /** What a guest in this room pays, per person (issue #30); null or left out: the trip's price. */
  priceCents?: number | null
  /**
   * What a guest pays on top of the room's price to have it to themselves (owner's decision, 2026-11-21). Only a room
   * that sleeps 2 offers it; null or left out: not offered.
   */
  wholeRoomExtraCents?: number | null
}

/** Whether a room offers "room to myself": it sleeps 2 and the organizer priced the upgrade. */
export const offersWholeRoom = (room: { capacity: number; wholeRoomExtraCents?: number | null }) =>
  room.capacity === 2 && (room.wholeRoomExtraCents ?? 0) > 0

/** What a guest in a room pays: its own price, or the trip's when it has none. */
export const roomPrice = (room: { priceCents?: number | null } | undefined, tripCents: number) =>
  room?.priceCents ?? tripCents

/**
 * Whether any room costs something other than the trip's price. Then guests must pick a room when they join, so they
 * sign the price of the room they'll be in (owner's decision, 2026-10-29).
 */
export const roomsPricedApart = (rooms: { priceCents?: number | null }[], tripCents: number) =>
  rooms.some((r) => roomPrice(r, tripCents) !== tripCents)

export const ROOMS_PRICED_APART =
  'Rooms with their own prices need guests to pick a room when they join, so they sign the price of the room they’ll be in.'

export const BED_TYPES = ['king', 'queen', 'double', 'twin', 'daybed', 'sofa-bed', 'bunk'] as const
export type BedType = (typeof BED_TYPES)[number]
export const BED_LABELS: Record<BedType, { label: string; sleeps: number }> = {
  king: { label: 'King', sleeps: 2 },
  queen: { label: 'Queen', sleeps: 2 },
  double: { label: 'Double', sleeps: 2 },
  twin: { label: 'Twin', sleeps: 1 },
  daybed: { label: 'Daybed', sleeps: 1 },
  'sofa-bed': { label: 'Pull-out sofa', sleeps: 2 },
  bunk: { label: 'Bunk bed', sleeps: 2 },
}

export const MAX_TRIP_ROOMS = 20

export interface PublicRoom {
  id: string
  name: string
  beds: string
  bedTypes: BedType[]
  capacity: number
  minPeople: number
  spotsLeft: number
  /** What a guest who picks it pays, per person, and the trip's payment plan at that price (issue #30). */
  priceCents: number
  paymentPlan: PlannedPayment[]
  /**
   * "Room to myself" (owner's decision, 2026-11-21): what it adds to the price, and the plan at that price, while the
   * room offers it and nobody is in it yet; null otherwise.
   */
  wholeRoom: { extraCents: number; paymentPlan: PlannedPayment[] } | null
}

/** What a signed-in guest sends from the join page: their details, and their signature on the agreement. */
export interface JoinInput {
  name: string
  phone: string
  email: string
  /** Optional: the room they'd like, and who they'd share with. */
  roomId?: string | null
  roomNote?: string
  /** They take the room to themselves, at its upgraded price. */
  wholeRoom?: boolean
  /** Their full name, typed as their signature; '' on a trip that doesn't collect payments (no agreement, issue #153). */
  typedName: string
  /** The "I agree" box, unticked until they tick it; false with no agreement. */
  agreed: boolean
  /**
   * The SHA-256 of the agreement they were shown, so a trip changed in the meantime is never signed unseen; left out
   * on a trip that doesn't collect payments.
   */
  agreementHash?: string
  /**
   * The version of Travel HQ's Terms of Use they ticked, when the join page asked (only someone who hasn't accepted
   * the current version is asked). Refused unless it is the current version.
   */
  termsVersion?: string
  /** The Terms of Use box, ticked; required with `termsVersion`. */
  termsAgreed?: boolean
  /**
   * Signing up someone else (a child, a roommate) whom the signer looks after: the name, phone and email are the
   * traveler's (theirs or the signer's), the typed name is the signer's, and they sign the agreement on the
   * traveler's behalf (`JoinView.agreementOnBehalf`).
   */
  onBehalf?: boolean
  /** The secret of the gift link they came from (issue #124): signing claims that spot, with nothing to pay. */
  gift?: string
  /** The add-ons they pick as they sign (issue #14): each a charge on their balance, kept with their signature. */
  addOnIds?: string[]
}

/**
 * Someone removed as an organizer after taking a spot signing the trip agreement to keep it (Guest.mustSign): the name
 * typed as their name on the trip, the box ticked, and the agreement they read (at their room's price).
 */
export interface SignNowInput {
  typedName: string
  agreed: true
  agreementHash: string
  termsVersion?: string
  termsAgreed?: boolean
}

/** Taking over the place someone signed you up with: the Terms of Use, when the join page asked for them. */
export interface ClaimInput {
  termsVersion?: string
  termsAgreed?: boolean
}

/** Where the on-behalf agreement names the person signing and the traveler, filled in as they type them. */
export const AGREEMENT_SIGNER = '[[signer]]'
export const AGREEMENT_TRAVELER = '[[traveler]]'

/**
 * The on-behalf agreement with both names in it (owner's decision, 2026-10-28), as the screen shows it and as it's
 * kept once signed: the same function on both sides, so what's kept is what was shown. A name not typed yet shows as
 * `blank`.
 */
export function fillAgreementNames(
  text: string,
  signer: string,
  traveler: string,
  blank = { signer: '[your full name]', traveler: '[their full name]' }
): string {
  const tidy = (name: string, empty: string) => name.trim().replace(/\s+/g, ' ') || empty
  return text
    .split(AGREEMENT_SIGNER)
    .join(tidy(signer, blank.signer))
    .split(AGREEMENT_TRAVELER)
    .join(tidy(traveler, blank.traveler))
}

/** The trip agreement as it stands for a trip today, before anyone signs it. */
export interface AgreementPreview {
  text: string
  textHash: string
  templateVersion: string
}

/** The signed-in guest's own place on a trip, as their join page shows it. */
export interface MyGuest {
  id: string
  status: GuestStatus
  firstName: string
  lastName: string
  spotPaidAt: string | null
  refundSentAt: string | null
  /** When they dropped out (their page says only that, owner's decision 2026-12-06); null unless they did. */
  droppedOutAt: string | null
  /** On the waitlist, and whether an organizer offered them a spot. */
  waitlistedAt: string | null
  offeredAt: string | null
  roomId: string | null
  terms: GuestTerms | null
  agreement: SignedAgreement | null
  payments: Payment[]
  /** The credits and charges that count on their balance, with the organizer's reasons, oldest first. */
  adjustments: BalanceAdjustment[]
  /**
   * How to pay the organizer: the methods and the note. Only ever sent to a guest who joined (on an accept_first
   * trip, once accepted); empty otherwise.
   */
  paymentMethods: PaymentMethod[]
  paymentInstructions: string
  /** Where to forward a payment receipt (the trip's receipts address), under the same rule; null when there's none. */
  receiptsEmail: string | null
  /**
   * An organizer going on their own trip (issue #53): the trip's id, so their trip page can change their own room
   * through Trip Control's route (owner's decision, 2026-11-28). null for everyone else.
   */
  organizerTripId: string | null
  /**
   * What an organizer going on their own trip put in ("You put in" in the trip editor), counted as paid; 0 for everyone
   * else. Their payment history lists it (owner's ask, 2026-12-06).
   */
  ownPartCents: number
  /** Removed as an organizer after taking a spot: signs the trip agreement to keep it (see Guest.mustSign). */
  mustSign: boolean
}

/** The join page: the trip, the agreement to sign, and the guest's own place once they've joined. */
export interface JoinView {
  trip: PublicTrip
  agreement: AgreementPreview
  me: MyGuest | null
  /**
   * The agreement as someone signs it on behalf of a traveler they look after, with AGREEMENT_SIGNER and
   * AGREEMENT_TRAVELER where the names go (fillAgreementNames); its fingerprint is of this text, before the names.
   */
  agreementOnBehalf: AgreementPreview
  /** The travelers this person signed up and looks after on this trip, in the order they signed them up. */
  managed: MyGuest[]
  /**
   * Someone signed this person up with one of their emails and they haven't joined themselves: who signed (the name
   * they typed). Saying "That's me" takes over that place (ClaimInput).
   */
  claimable: { signedBy: string } | null
  /** Where this person stands with Travel HQ's Terms of Use: the join page asks for them if not accepted. */
  termsOfUse: TermsStatus
  /**
   * The agreement for each room priced apart from the trip (issue #30): picking it, the guest signs its price. Rooms
   * not listed take `agreement` (and `agreementOnBehalf`).
   */
  roomAgreements: {
    roomId: string
    /** The agreement at the room's "room to myself" price. */
    wholeRoom?: boolean
    agreement: AgreementPreview
    agreementOnBehalf: AgreementPreview
  }[]
  /**
   * Who's already in each room, as "First L.", accepted guests only: the room picker shows it so guests can see who
   * they'd share with. Only here, for a signed-in guest, never on the public trip page.
   */
  roomGuests: { roomId: string; names: string[] }[]
  /**
   * Every section of the trip, those for accepted guests only included, when the caller (or a traveler they look
   * after) is accepted; null otherwise, and the page shows the trip's public sections (issue #85).
   */
  sections: TripSection[] | null
  /**
   * The itinerary for guests (itineraryForGuests), one for accepted guests only included, when the caller (or a
   * traveler they look after) is accepted; null otherwise, and the page shows the trip's public one (issue #174).
   */
  itinerary: TripItinerary | null
  /** The floor plan the organizer shared, when the caller (or a traveler they look after) is accepted; else null. */
  floorPlan: SharedRoomPlan | null
  /**
   * The gift the caller came to claim (issue #124), when the page was opened from a gift link they can claim: the
   * agreements above are then worded for the gift. null otherwise.
   */
  gift: { giverName: string; name: string; occasion: GiftOccasion } | null
}

/** The organizer's changes to one guest from the Trip Control panel. */
export interface GuestUpdate {
  /** Accept, turn down, or put back to waiting. */
  status?: GuestStatus
  /** Offer a waitlisted guest the spot that opened (on the pay-first trips; accepting does it on the others). */
  offerSpot?: boolean
  /** Take back an offer nobody has paid toward: the guest goes back on the waitlist. */
  withdrawOffer?: boolean
  /** Turning down a guest whose payment arrived needs this: the organizer says the refund went out. */
  refundSent?: boolean
  /**
   * An accepted guest dropped out: they come off the trip with this refund (whole cents), which the organizer says they
   * sent. Again on a guest who already dropped out, it changes the refund (one sent later, once their spot is filled).
   */
  dropOut?: { refundCents: number }
  /** Move the guest to a room, or null for no room. */
  roomId?: string | null
  /** Who looks after them: another guest on the trip with an account (by guest id), or null for themselves. */
  managedBy?: string | null
  /** A corrected email address, after emails to the old one bounced. Clears the email problem. */
  email?: string
  /** The organizer saw the email problem (a spam complaint): clears it without changing the address. */
  emailProblemSeen?: boolean
}

/**
 * Travel HQ's own documents, apart from any trip agreement: the Terms of Use everyone accepts, and the Organizer
 * Terms anyone who runs a trip accepts as well.
 */
export type TermsKind = 'use' | 'organizer'

export interface TermsSection {
  heading: string
  body: string
  /**
   * How to lay the body out, where it mixes the agreement's own words with notes about them (the trip agreement in
   * the Organizer Terms): the same words as `body`, which alone sets the version.
   */
  parts?: TermsPart[]
}

/**
 * A piece of a section: the document's own words, or a note about them (which isn't part of what anyone signs) and
 * the wording it introduces, each version named by the trip setting that picks it.
 */
export type TermsPart =
  | { kind: 'text'; text: string }
  | { kind: 'note'; text: string; versions: { label?: string; text: string }[] }

/** One of Travel HQ's documents. `version` is the fingerprint of its wording: change a word and it changes. */
export interface TermsDocument {
  kind: TermsKind
  title: string
  version: string
  sections: TermsSection[]
}

/** Both documents, as the /terms page and the Terms screens show them. */
export interface PublicTerms {
  use: TermsDocument
  organizer: TermsDocument
}

/** Where the signed-in person stands with one document. */
export interface TermsStatus {
  version: string
  accepted: boolean
  /** They accepted an earlier version, so the screen says the Terms were updated rather than asking for the first time. */
  previouslyAccepted: boolean
}

export interface MyTerms {
  use: TermsStatus
  organizer: TermsStatus
}

/** The versions the person accepts, as shown to them. Accepting the Organizer Terms takes the Terms of Use with it. */
export interface AcceptTermsInput {
  use: string
  organizer?: string
}

/** The code on a 403 from an organizer route while the person hasn't accepted the current Organizer Terms. */
export const TERMS_REQUIRED_CODE = 'terms_required'

/** app-wide values the platform admin sets in the Admin toolbox (System Settings). */
export interface SystemSettings {
  /**
   * On the trips where guests pay before they're accepted, joining goes to the waitlist once the guests who can see
   * how to pay fill the spots left plus this percent of them, rounded up. 0 to 100.
   */
  waitlistBufferPercent: number
  /**
   * The limited preview (issue #39): on, only admins and people approved for early access start trips, and people
   * who run a trip can refer others. Off, anyone signed in starts trips and referrals are hidden.
   */
  limitedPreview: boolean
  /**
   * After an email telling an organizer what needs them, the hours before the next one to the same person: what comes
   * up meanwhile waits and goes in that one email. 1 to 24.
   */
  alertWindowHours: number
}

// ── What needs the organizer ─────────────────────────────────────────────────
// The rules for Trip Control's Actions, shared so the API counts the same things the screen lists (the red count in
// the account menu and on Your trips). The screen adds the words.

/** One thing the organizer does next for a guest. */
export type GuestAction =
  // A payment the guest reported, to confirm (in one tap) or, when it is short of what was due, to review. One transfer
  // for several travelers is one action: its payments share the key (the transfer).
  | { kind: 'payment'; key: string; payment: Payment; due: number; short: boolean }
  // A guest ready to accept: signed, and on the pay-first trips some payment arrived.
  | { kind: 'accept'; key: string }
  // Their payment arrived but every spot is taken: they're owed it back.
  | { kind: 'refund'; key: string; paidCents: number }
  // Emails to them bounced (fix the address) or they marked one as spam (the organizer just needs to know).
  | { kind: 'email'; key: string; problem: 'bounced' | 'complained' }
  // Their room costs more or less than the price they signed (issue #30): charge or credit the difference, or leave it.
  | { kind: 'room_price'; key: string; diffCents: number }

/** Money the organizer confirmed arrived from a guest (refunded payments don't count). */
export const confirmedCents = (g: Guest): number =>
  g.payments
    .filter((p) => p.status === 'confirmed')
    .reduce((n, p) => n + (p.receivedPaymentAmount ?? 0), 0)

/**
 * What was due when a payment was reported, as the guest saw it then: the first payment, less what they had already
 * reported or had confirmed before this one (payments not received don't count). Zero once the spot was covered.
 */
export function dueWhenSent(payment: Payment, payments: Payment[], terms: GuestTerms): number {
  const before = payments
    .filter((p) => p.reportedAt < payment.reportedAt && p.id !== payment.id)
    .reduce(
      (n, p) =>
        n +
        (p.status === 'confirmed'
          ? (p.receivedPaymentAmount ?? 0)
          : p.status === 'reported'
            ? p.guestPaymentAmount
            : 0),
      0
    )
  return Math.max(0, terms.firstInstallmentCents - before)
}

/**
 * Guests waiting on the waitlist for a spot (not yet offered one), in the order they joined it. The order is only for
 * reading: the organizer offers a spot to anyone on it (owner's decision, 2026-10-27).
 */
export function waitlist(guests: Guest[]): Guest[] {
  return guests
    .filter((g) => g.status === 'interested' && g.waitlistedAt && !g.offeredAt)
    .sort((a, b) => a.waitlistedAt!.localeCompare(b.waitlistedAt!))
}

/**
 * Whether someone joining now goes on the waitlist, as the database decides it (trip_waitlisting): every spot taken,
 * or, where guests pay first, the guests who can already see how to pay (waiting, not refunded, not on the waitlist
 * unless offered a spot) fill the spots left plus the trip's waitlist buffer (its own, or System Settings'), rounded up.
 */
export function waitlisting(
  trip: { maxGuests: number | null; joinMode: JoinMode; waitlistBufferPercent: number },
  guests: Guest[],
  /** Spots held by gift links not yet claimed (openGifts). */
  held = 0
): boolean {
  if (trip.maxGuests === null) return false
  const spotsLeft = trip.maxGuests - held - guests.filter((g) => g.status === 'approved').length
  if (spotsLeft <= 0) return true
  if (trip.joinMode === 'accept_first') return false
  const inLine = guests.filter(
    (g) => g.status === 'interested' && !g.refundSentAt && (!g.waitlistedAt || g.offeredAt)
  ).length
  return inLine >= spotsLeft + Math.ceil((spotsLeft * trip.waitlistBufferPercent) / 100)
}

/** Spots taken: accepted guests, and gift links that hold a spot until they're claimed (issue #124). */
export const spotsTaken = (trip: Pick<OrganizerTrip, 'guests' | 'gifts'>): number =>
  trip.guests.filter((g) => g.status === 'approved').length + openGifts(trip)

/**
 * The name on a gift, as the trip page and the floor plan show people: "First L." ("Marcus Thompson" reads
 * "Marcus T."; a first name alone stays as it is).
 */
export const giftShortName = (name: string): string => {
  const [first, ...rest] = name.trim().split(/\s+/)
  const initial = rest.join(' ').charAt(0).toUpperCase()
  return initial ? `${first} ${initial}.` : (first ?? '')
}

/** Every spot is taken (spotsTaken at the limit). */
export const tripFull = (trip: OrganizerTrip): boolean =>
  trip.maxGuests !== null && spotsTaken(trip) >= trip.maxGuests

/** What the organizer does next for one guest, if anything: the trip's own steps, then an email problem. */
export function guestActions(g: Guest, trip: OrganizerTrip): GuestAction[] {
  const steps = tripSteps(g, trip)
  if (g.status === 'declined') return steps
  if (g.terms && g.roomPriceDiffCents !== 0)
    steps.push({ kind: 'room_price', key: `${g.id}-room-price`, diffCents: g.roomPriceDiffCents })
  return g.emailProblem
    ? [...steps, { kind: 'email', key: `${g.id}-email`, problem: g.emailProblem }]
    : steps
}

function tripSteps(g: Guest, trip: OrganizerTrip): GuestAction[] {
  if (g.status === 'declined' || !g.signedAt) return []
  const full = tripFull(trip)
  // Someone on the waitlist waits for the organizer to pick them (waitlistSpotOpen), not for an action of their own.
  if (g.status === 'interested' && g.waitlistedAt && !g.offeredAt) return []
  // Without payments (issue #153) nobody pays first: a guest waiting is one to accept.
  const payFirst = trip.joinMode !== 'accept_first' && trip.collectsPayments
  const paid = confirmedCents(g)
  const out: GuestAction[] = g.payments
    .filter((p) => p.status === 'reported')
    .map((p) => {
      const due = g.terms ? dueWhenSent(p, g.payments, g.terms) : 0
      return {
        kind: 'payment',
        key: p.transferId ?? p.id,
        payment: p,
        due,
        short: p.guestPaymentAmount < due,
      }
    })
  if (g.status !== 'interested') return out
  if (full) {
    if (paid && !g.refundSentAt)
      out.push({ kind: 'refund', key: `${g.id}-refund`, paidCents: paid })
    return out
  }
  if (payFirst && !paid) return out
  out.push({ kind: 'accept', key: `${g.id}-accept` })
  return out
}

/**
 * A spot opened while people wait on the waitlist: one action for the trip, to open the waitlist and offer it to
 * whoever the organizer picks. On an accept-first trip, a spot not taken. On the others, more spots left than guests
 * already able to pay for one (waiting, not refunded, not on the waitlist unless offered a spot): the buffer that lets
 * newcomers join (waitlisting) doesn't count here, so one spot asks for one offer.
 */
export function waitlistSpotOpen(trip: OrganizerTrip): boolean {
  if (waitlist(trip.guests).length === 0 || tripFull(trip)) return false
  // Without payments (issue #153) the organizer accepts someone from the waitlist straight away, as on accept-first.
  if (trip.joinMode === 'accept_first' || !trip.collectsPayments || trip.maxGuests === null)
    return true
  const spotsLeft = trip.maxGuests - spotsTaken(trip)
  const inLine = trip.guests.filter(
    (g) => g.status === 'interested' && !g.refundSentAt && (!g.waitlistedAt || g.offeredAt)
  ).length
  return spotsLeft > inLine
}

/** How many days before a vendor payment's due date the organizers are reminded, and it joins the Actions (issue #116). */
export const VENDOR_REMINDER_DAYS = 7

/** The vendor payments that need the organizer now: still owed, and due within VENDOR_REMINDER_DAYS or overdue. */
export function vendorPaymentsDue(
  trip: Pick<OrganizerTrip, 'expensesDue' | 'timeZone'>,
  now = new Date()
): Expense[] {
  const d = new Date(`${tripToday(trip.timeZone, now)}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + VENDOR_REMINDER_DAYS)
  const until = d.toISOString().slice(0, 10)
  return trip.expensesDue.filter((e) => !e.paidOn && e.dueOn !== null && e.dueOn <= until)
}

/**
 * The key dates only organizers see that need them now (issue #117; owner's ask, 2026-12-16): not marked done, and
 * from the day their reminder goes out (a week before, VENDOR_REMINDER_DAYS, with no reminder) until marked done,
 * even once the date has passed. Soonest first, as the editor keeps them.
 */
export function organizerDatesDue(
  trip: Pick<OrganizerTrip, 'keyDates' | 'timeZone'>,
  now = new Date()
): TripKeyDate[] {
  const today = tripToday(trip.timeZone, now)
  return trip.keyDates.filter((k) => {
    if (!k.organizersOnly || k.doneOn || !k.date) return false
    const d = new Date(`${k.date}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() - (k.remindDaysBefore ?? VENDOR_REMINDER_DAYS))
    return d.toISOString().slice(0, 10) <= today
  })
}

/** A guest's payment past its due date (issue #170): the latest one not covered yet, and what they owe by it. */
export interface LatePayment {
  guest: Guest
  /** Which payment, from 1, of how many. */
  n: number
  count: number
  dueOn: string
  owedCents: number
}

/**
 * Guests behind on their payment plan (issue #170): from the day after a due date, on the trip's own clock, while what
 * they owe by it isn't paid or reported, until the trip ends. One per guest, for the latest date they missed. Each is one of Trip Control's
 * Actions, with a Nudge button. Nobody is ever dropped for it: the organizer decides.
 */
export function latePayments(
  trip: Pick<
    OrganizerTrip,
    'guests' | 'joinMode' | 'paymentDueDates' | 'collectsPayments' | 'timeZone' | 'endDate'
  >,
  now = new Date()
): LatePayment[] {
  const today = tripToday(trip.timeZone, now)
  // Once the trip is over, what's still owed is the organizer's to sort out, not an action.
  if (!trip.collectsPayments || today > trip.endDate) return []
  const out: LatePayment[] = []
  for (const guest of trip.guests) {
    if (!getsPaymentNudges(trip.joinMode, guest)) continue
    const dates = dueDatesOf(guest, trip)
    for (let i = dates.length - 1; i >= 0; i--) {
      if (dates[i] >= today) continue
      const owedCents = owedBy(guest.terms!, i + 1)
      if (owedCents > 0)
        out.push({ guest, n: i + 1, count: dates.length, dueOn: dates[i], owedCents })
      break
    }
  }
  return out.sort((a, b) => a.dueOn.localeCompare(b.dueOn))
}

/**
 * A late payment email, scheduled (a day and a week after a due date) or from Nudge: a guest gets at most one every 24
 * hours, whoever sends it, and a guest who had one leaves Actions for those 24 hours (owner's decisions, 2026-12-19).
 */
export const isLateKey = (key: string) => key.startsWith('nudge:') || /:late\d+$/.test(key)
export const LATE_EMAIL_GAP_MS = 24 * 60 * 60 * 1000

/** Whether a guest last emailed about being late at `last` (ISO or Date) may get another at `now`. */
export const mayEmailLate = (last: Date | string | undefined, now = new Date()) =>
  !last || now.getTime() - new Date(last).getTime() >= LATE_EMAIL_GAP_MS

/** The late guests in Trip Control's Actions: those not emailed about it in the last 24 hours. */
export const lateActions = (
  trip: Parameters<typeof latePayments>[0] & Pick<OrganizerTrip, 'lateEmailedAt'>,
  now = new Date()
): LatePayment[] =>
  latePayments(trip, now).filter((l) => mayEmailLate(trip.lateEmailedAt?.[l.guest.id], now))

/** How many days a gift link waits unclaimed before it joins the Actions (issue #124, owner's decision 2026-11-28). */
export const GIFT_REMINDER_DAYS = 7

/** Gift links nobody has claimed in GIFT_REMINDER_DAYS: each is one of Trip Control's Actions, oldest first. */
export function giftsWaiting(trip: Pick<OrganizerTrip, 'gifts'>, now = new Date()): TripGift[] {
  const before = now.getTime() - GIFT_REMINDER_DAYS * 24 * 60 * 60 * 1000
  return trip.gifts
    .filter((g) => !g.claimedAt && new Date(g.createdAt).getTime() <= before)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/** Everything that needs the organizer on a trip: the red count beside Actions. */
export const tripActionCount = (trip: OrganizerTrip): number =>
  new Set(trip.guests.flatMap((g) => guestActions(g, trip).map((a) => a.key))).size +
  (waitlistSpotOpen(trip) ? 1 : 0) +
  trip.receipts.unmatched.length +
  trip.questionsWaiting +
  trip.changeRequestsOpen.length +
  vendorPaymentsDue(trip).length +
  organizerDatesDue(trip).length +
  giftsWaiting(trip).length +
  lateActions(trip).length

/** The red count in the account menu: each trip or trip page that needs the signed-in person, and how many things. */
export interface MyActions {
  total: number
  items: {
    /** Where to go: a trip's Trip Control (organizer), or a guest's join page. */
    href: string
    name: string
    count: number
    /** 'organizer' for a trip they run; 'guest' for one they joined (something to pay). */
    as: 'organizer' | 'guest'
  }[]
  /**
   * Asked from a Home Screen app (`?badge=1`): the count for its icon. Payments due on trips they joined count for
   * everyone; what needs them on trips they run only with the paid Home Screen badge (owner's decision, 2026-12-16).
   */
  badge?: number
}

/** An organizer asking for something Travel HQ doesn't do yet (for now, other refund terms). */
export interface OrganizerRequestInput {
  kind: 'refund_terms' | 'feature_access'
  /** feature_access only: the paid feature they asked to try. */
  feature?: PaidFeature
  /** The trip they were setting up, if it's saved. */
  tripId?: string
  text: string
}

/**
 * A request as the Admin toolbox lists it: an organizer's other refund terms, or someone asking for early access to
 * start trips while Travel HQ is a limited preview (from the public early access form, so name and email as typed).
 */
export interface OrganizerRequest {
  id: string
  kind: 'refund_terms' | 'early_access' | 'feature_access'
  /** feature_access only: the paid feature they asked to try ('' otherwise). */
  feature: PaidFeature | ''
  /** Who asked, by name and email, and the trip they were setting up. */
  userName: string
  userEmail: string
  tripName: string
  text: string
  createdAt: string
  /** Early access only: who referred them (by name, '' when they asked themselves), and whether the admin approved. */
  referredBy: string
  approved: boolean
}

/**
 * Organizer help (issue #66): Travel HQ's own answers to organizers' questions, behind the Help button on every
 * organizer page. Not the trip page's Questions, which organizers write for their guests (issue #13).
 *
 * Where an answer shows first: one of the trip editor's steps, or Trip Control.
 */
export type HelpPage =
  | 'editor:basics'
  | 'editor:signups'
  | 'editor:rooms'
  | 'editor:pricing'
  | 'editor:payments'
  | 'editor:customization'
  | 'control'
  | 'features'
  | 'planner'
  | 'itineraries'
  | 'people'

export const HELP_PAGES: { value: HelpPage; label: string }[] = [
  { value: 'editor:basics', label: 'Editor: Trip basics' },
  { value: 'editor:signups', label: 'Editor: Sign-ups and the trip page' },
  { value: 'editor:rooms', label: 'Editor: Rooms' },
  { value: 'editor:pricing', label: 'Editor: Pricing' },
  { value: 'editor:payments', label: 'Editor: Payments' },
  { value: 'editor:customization', label: 'Editor: Customization' },
  { value: 'control', label: 'Trip Control' },
  { value: 'features', label: 'Your Membership' },
  { value: 'planner', label: 'Room planner' },
  { value: 'itineraries', label: 'Your itineraries' },
  { value: 'people', label: 'Your people' },
]

/** The sections of "All topics", in order. */
export type HelpTopic = 'start' | 'rooms' | 'signups' | 'payments' | 'tripPage' | 'questions'

export const HELP_TOPICS: { value: HelpTopic; label: string }[] = [
  { value: 'start', label: 'Getting started' },
  { value: 'rooms', label: 'Room planner' },
  { value: 'payments', label: 'Payments' },
  { value: 'tripPage', label: 'The trip page' },
  { value: 'questions', label: 'Guests’ questions' },
  // Last on purpose (owner's ask, 2026-11-02): the Yahoo and "If I'm going" questions come after the rest.
  { value: 'signups', label: 'Sign-ups' },
]

export const HELP_QUESTION_MAX = 300
export const HELP_ANSWER_MAX = 4000
/** What an organizer types into "Ask us a question". */
export const HELP_ASK_MAX = 2000

/** One answer as organizers see it. The answer is plain text; a blank line starts a new paragraph. */
export interface HelpEntry {
  key: string
  topic: HelpTopic
  question: string
  answer: string
  pages: HelpPage[]
}

/** An answer as the admin's Help page shows it: where it comes from, and whether its default moved on since. */
export interface AdminHelpEntry extends HelpEntry {
  /** Travel HQ's default as is, the admin's version of a default, or one the admin added. */
  source: 'default' | 'edited' | 'added'
  hidden: boolean
  /** Edited only: the default in code changed after the admin's edit, so the admin should look again. */
  defaultChanged: boolean
  /** Edited only: the default it replaces. */
  original: { question: string; answer: string } | null
}

/** The admin adding or changing an answer. */
export interface HelpEntryInput {
  topic: HelpTopic
  question: string
  answer: string
  pages: HelpPage[]
  hidden: boolean
}

/** An organizer asking us: the question, the page they were on, and the trip when there is one. */
export interface HelpAskInput {
  question: string
  page: HelpPage
  tripId?: string
}

/** A question an organizer asked, as the admin's Help page lists it. */
export interface AdminHelpQuestion {
  id: string
  question: string
  page: HelpPage
  tripName: string
  userName: string
  userEmail: string
  createdAt: string
  /** null until the admin answers. */
  answer: string | null
  answeredAt: string | null
}

/** The admin's answer, emailed to the organizer, and optionally added to the help for everyone. */
export interface HelpAnswerInput {
  answer: string
  addToHelp: { question: string; topic: HelpTopic; pages: HelpPage[] } | null
}

/** What answering a question did: the email to the organizer went, and the help got the answer (when asked to). */
export interface HelpAnswerResult {
  emailed: boolean
  added: boolean
}

/** A variable an email template can use, as the Emails page lists it; a list has fields for inside {{#each}}. */
export interface EmailVariable {
  path: string
  label: string
  fields?: { name: string; label: string }[]
}

/** One email Travel HQ sends, as the Admin toolbox's Emails page edits it. */
export interface EmailTemplateView {
  kind: string
  name: string
  /** When it goes out, in one line. */
  when: string
  subject: string
  /** HTML with {{variables}}, inside Travel HQ's frame when sent. */
  body: string
  /** The variables this email may use, in groups ("Trip", "Guest", "Payment details"). */
  variables: { group: string; items: EmailVariable[] }[]
  /** Still the wording Travel HQ started with (no admin version saved). */
  isDefault: boolean
  updatedAt: string | null
}

export interface EmailTemplateInput {
  subject: string
  body: string
}

/** Who a preview is written to: a guest who can pay now, one who can't yet, or one on the waitlist. */
export type EmailPreviewGuest = 'can_pay' | 'not_yet' | 'waitlisted'

/** A template filled in for a sample guest, or what's wrong with its subject and its body, each shown beside it. */
export interface EmailPreview {
  subjectProblems: string[]
  bodyProblems: string[]
  subject: string
  html: string
  text: string
}

/** A bounce, a send blocked because the address bounced before, or a spam complaint, as Resend reported it. */
export interface EmailProblemNotice {
  id: string
  address: string
  kind: 'bounced' | 'blocked' | 'complained'
  /** The email's subject, and Resend's reason (the receiving server's words). */
  subject: string
  detail: string
  at: string
  /** The guests on that address now, and whether each one's problem is still waiting for their organizer. */
  guests: { tripId: string; tripName: string; name: string; open: boolean }[]
}

/** What became of an email: what sending said, then what Resend reported. */
export type EmailSendStatus =
  | 'sent'
  | 'mocked'
  | 'not_deliverable'
  | 'failed'
  | 'delivered'
  | 'delayed'
  | 'bounced'
  | 'blocked'
  | 'complained'

/** One email Travel HQ sent, for the Admin toolbox's Sent Emails: the envelope, never what it said. */
export interface AdminSentEmail {
  id: string
  /** Which email (EmailTemplate kind), and its name on the Emails page. */
  kind: string
  kindName: string
  to: string
  subject: string
  tripId: string | null
  tripName: string | null
  status: EmailSendStatus
  /** Resend's reason, for a bounce or a failure. */
  detail: string
  sentAt: string
  statusAt: string
  /** Resend's id for it, to look it up in Resend; null when it never reached Resend (not sent, or failed). */
  resendId: string | null
}

/** The last 30 days of sent emails, newest first, and every kind of email (for the filter). */
export interface AdminSentEmails {
  emails: AdminSentEmail[]
  kinds: { kind: string; name: string }[]
}

/** One number on the Admin toolbox's Metrics page: all time, and the last 30 days. */
export interface AdminMetric {
  total: number
  recent: number
}

/** The Admin toolbox's Metrics: sample trips left out. Money in cents. */
export interface AdminMetrics {
  /** People who accepted the Terms of Use. */
  users: AdminMetric
  /** Trips created (a deleted trip counts until it is erased). */
  trips: AdminMetric
  /** Trips published, not deleted, with at least one accepted guest: real trips, not drafts. */
  liveTrips: number
  /** Payments an organizer confirmed, and the money they recorded. */
  payments: AdminMetric
  paymentCents: AdminMetric
  /** Payments a guest reported that wait for the organizer. */
  paymentsWaiting: number
  /** Every payment by who put it in: the guest, the organizer, or a forwarded receipt. */
  loggedBy: { guest: number; organizer: number; email: number }
  /** Requests turned away before any route (scanners): the last 24 hours, 7 days, and the 7 days' top 5 paths. */
  botRequests: { day: number; week: number; topPaths: { path: string; count: number }[] }
}

/** A reminder still to go out, for Trip Control's Reminders section. */
export interface UpcomingReminder {
  date: string
  label: string
  paymentDue: boolean
  /** The day it goes out ('YYYY-MM-DD'), in the morning (US time). */
  sendOn: string
  /** Who it would go to if it went out now, by name: accepted guests, or for a payment those who owe by then. */
  to: string[]
}

/** A reminder that went out: to whom, and when it started. */
export interface SentReminder {
  date: string
  label: string
  paymentDue: boolean
  sentAt: string
  to: string[]
}

export interface TripReminders {
  upcoming: UpcomingReminder[]
  sent: SentReminder[]
  /** Guests who stopped updates for this trip, by name: reminders skip them. */
  stopped: string[]
}

/** The "Stop updates for this trip" page, reached from the link in a reminder. */
export interface StopUpdatesView {
  tripName: string
  firstName: string
  stopped: boolean
  /** The link is from the trip's Interested list (issue #77), not a guest's: they only get announcement emails. */
  interested: boolean
  /** The link is from a join nudge (issue #176): someone who started joining and never finished. */
  joining: boolean
}

// ── Your people (issue #183) ──────────────────────────────────────────────────

/** Where someone stood on one trip, in the words Trip Control uses. */
export type YourPersonStatus =
  | 'accepted'
  | 'pending'
  | 'waitlist'
  | 'dropped_out'
  | 'declined'
  | 'interested'
  /** On no trip yet: the organizer imported them (a filter only, never a trip's status). */
  | 'imported'

export const YOUR_PERSON_STATUSES: { value: YourPersonStatus; label: string }[] = [
  { value: 'accepted', label: 'Accepted' },
  { value: 'pending', label: 'Pending' },
  { value: 'waitlist', label: 'Waitlist' },
  { value: 'dropped_out', label: 'Dropped out' },
  { value: 'declined', label: 'Turned down' },
  { value: 'interested', label: 'Interested' },
  { value: 'imported', label: 'Imported' },
]

/** One trip someone was on, and where they stood. */
export interface YourPersonTrip {
  tripId: string
  tripName: string
  /** The trip's first day (YYYY-MM-DD), or null while it has no dates. */
  startDate: string | null
  status: YourPersonStatus
}

/**
 * One person on Your people (owner's decisions, 2026-12-18): everyone on the guest lists and Interested lists of the
 * trips the organizer owns, one row per email, with the trips they were on.
 */
export interface YourPerson {
  /** Their email, lowercased: the row's key. */
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string
  trips: YourPersonTrip[]
  /** The trips they were invited to from Your people. */
  invitedTripIds: string[]
  /** They used "Stop invites" in one of this organizer's invites, so they can't be invited. */
  stopped: boolean
  /** Emails to them bounced or were marked spam, so they can't be invited. */
  cantEmail: boolean
  /**
   * The organizer imported them. Until they're on one of the organizer's trips they get one invite at most, and the
   * organizer can remove them.
   */
  imported: boolean
}

/** How many people one organizer can import themselves; a bigger list is emailed in (owner's decision, 2026-12-18). */
export const MAX_IMPORTED_PEOPLE = 50

/** One row of an imported list. */
export interface ImportedPersonInput {
  firstName: string
  lastName: string
  email: string
  phone: string
}

export interface ImportPeopleResult {
  added: number
  /** Already on Your people (from a trip, or imported before). */
  alreadyOnList: number
}

/** A trip the organizer owns that people can be invited to: published, not over. */
export interface InviteTrip {
  id: string
  name: string
  startDate: string | null
}

export interface YourPeopleView {
  /** The organizer has the paid feature; without it the list is empty and the page says it's paid. */
  has: boolean
  people: YourPerson[]
  inviteTrips: InviteTrip[]
  /** How many more people the organizer can import. Removing someone doesn't give the spot back. */
  importsLeft: number
}

export interface PeopleInviteInput {
  tripId: string
  /** The people ticked, by email. */
  emails: string[]
}

/** What an invite did: how many went, and how many were left out and why. */
export interface PeopleInviteResult {
  sent: number
  /** Already on the trip (its guests or its Interested list). */
  alreadyOn: number
  /** Invited to this trip before. */
  alreadyInvited: number
  /** Stopped invites from this organizer. */
  stopped: number
  /**
   * Couldn't be emailed (emails to them bounced or were marked spam, an address mail can't reach, or the send failed):
   * not marked invited.
   */
  failed: number
}

/** The "Stop invites" page, from the link in an invite email. */
export interface StopInvitesView {
  organizerName: string
  stopped: boolean
  /** The link's secret now: stopping gives it a new one, so only the page that stopped can undo it. */
  token: string
}

// ── Announcements (issue #12) ──────────────────────────────────────────────────

/**
 * Who a post is for: everyone accepted onto the trip, or the accepted guests who still owe when it goes. Guests who
 * haven't been accepted yet see no announcements (owner's decision, 2026-10-29).
 */
export type AnnouncementAudience = 'accepted' | 'owing'

export const ANNOUNCEMENT_MAX = 4000
export const REPLY_MAX = 2000

/** What an organizer writes in "Post an announcement". */
export interface AnnouncementInput {
  body: string
  audience: AnnouncementAudience
  /** Email it as well; guests who stopped updates still see it on their join page. */
  email: boolean
  pinned: boolean
  /**
   * Email it to the trip's Interested list too (issue #77; owner's decisions, 2026-11-14): optional per post, for a
   * post to everyone on the trip. Email only: they don't see it on the trip page and can't reply.
   */
  emailInterested: boolean
}

export interface AnnouncementReplyView {
  id: string
  /** "Monique H." for a guest; the organizer's first name. */
  authorName: string
  fromOrganizer: boolean
  body: string
  createdAt: string
  /** The caller wrote it, so they may remove it (organizers may remove any). */
  mine: boolean
}

export interface AnnouncementView {
  id: string
  authorName: string
  body: string
  audience: AnnouncementAudience
  pinned: boolean
  createdAt: string
  replies: AnnouncementReplyView[]
  /** Trip Control only: how many guests it was for when it went, and how many it was emailed to. */
  sentTo?: number
  emailedTo?: number
  /** Trip Control only: how many on the Interested list it was emailed to. */
  interestedEmailedTo?: number
}

/** Trip Control's Announcements: the posts, pinned first, and who each audience reaches now (for the dialog). */
export interface TripAnnouncements {
  announcements: AnnouncementView[]
  audiences: Record<AnnouncementAudience, { guests: number; stopped: number }>
  /** The Interested list an announcement can also be emailed to: people not accepted onto the trip, and how many of them stopped updates. */
  interested: { people: number; stopped: number }
}

/** The join page's Announcements: the posts for the caller (none until they're accepted), and whether they may reply. */
export interface GuestAnnouncements {
  announcements: AnnouncementView[]
  canReply: boolean
}

// ── Questions, the trip page's FAQ (issue #13) ─────────────────────────────────

export const QUESTION_MAX = 500
export const ANSWER_MAX = 4000

/**
 * Where a question stands: waiting for the organizers, answered for everyone (on the trip page), or answered for the
 * person who asked only (owner's decisions, 2026-10-28 and 2026-10-30).
 */
export type QuestionStatus = 'waiting' | 'public' | 'private'

/** A question and its answer as the trip page shows it to everyone. */
export interface FaqEntry {
  id: string
  question: string
  answer: string
}

/** One of the signed-in caller's own questions on a trip: their private answers and the ones still waiting. */
export interface MyQuestion {
  id: string
  question: string
  answer: string | null
  status: QuestionStatus
  createdAt: string
}

/** Trip Control's view of a question: who asked (null for one an organizer added), and its answer. */
export interface TripQuestion {
  id: string
  question: string
  answer: string | null
  status: QuestionStatus
  /** "Kendra M.", and whether they're a guest on the trip; null when an organizer added it. */
  askerName: string | null
  askerOnTrip: boolean
  createdAt: string
  answeredAt: string | null
}

/** Trip Control's Questions: waiting ones first (oldest first), then the trip page's in order, then private answers. */
export interface TripQuestions {
  waiting: TripQuestion[]
  published: TripQuestion[]
  private: TripQuestion[]
}

/** Answering a question, or adding or editing an entry: who sees the answer is 'public' or 'private'. */
export interface QuestionAnswerInput {
  question: string
  answer: string
  status: 'public' | 'private'
}

// ── Trip change requests (issue #82) ───────────────────────────────────────────

export const CHANGE_REQUEST_MAX = 1000
export const CHANGE_NOTE_MAX = 2000
export const CHANGE_REPLY_MAX = 2000

/**
 * Where an accepted guest's request for a change to their trip stands: open, done, or not possible (owner's decisions,
 * 2026-11-15). Always private: never on the trip page.
 */
export type ChangeRequestStatus = 'open' | 'done' | 'declined'

/** One of the signed-in guest's own requests, with the organizer's message once it's closed. Never the notes. */
export interface MyChangeRequest {
  id: string
  request: string
  status: ChangeRequestStatus
  reply: string | null
  createdAt: string
  closedAt: string | null
}

/** What the trip page needs for a guest's requests: whether they can ask (accepted), and theirs, newest first. */
export interface MyChangeRequests {
  canAsk: boolean
  requests: MyChangeRequest[]
}

/** An organizer's note on a request, to track it happening. Only the trip's organizers see notes. */
export interface ChangeNote {
  id: string
  text: string
  authorName: string
  createdAt: string
}

/** Trip Control's view of a request: who asked, about which guest, its notes oldest first, and how it was closed. */
export interface TripChangeRequest {
  id: string
  guestId: string
  /** The guest it's about, "Kendra Mills", and who asked when that's someone else (who signed them up). */
  guestName: string
  requesterName: string
  request: string
  status: ChangeRequestStatus
  reply: string | null
  closedByName: string | null
  createdAt: string
  closedAt: string | null
  notes: ChangeNote[]
}

/** Closing a request: done, or not possible ('declined'), with a message to the guest (required when not possible). */
export interface ChangeCloseInput {
  status: 'done' | 'declined'
  reply: string
}

// ── Requests to guests (issue #18) ──────────────────────────────────────────────

export const REQUEST_TITLE_MAX = 100
export const REQUEST_NOTE_MAX = 1000
export const REQUEST_QUESTION_MAX = 300
export const REQUEST_QUESTIONS_MAX = 20
export const REQUEST_CHOICES_MAX = 12
export const REQUEST_CHOICE_MAX = 100
export const REQUEST_ANSWER_MAX = 1000
/** Answers are deleted this many days after the trip's last day (owner's decision, 2026-10-29). */
export const ANSWERS_KEPT_DAYS = 30

/**
 * How a question is answered: a short answer typed in, a place (an address or a place's name, typed in; organizers can
 * open it in Maps), a date and time (YYYY-MM-DDTHH:mm, the trip's own clock), or one of the organizer's choices.
 */
export type RequestQuestionKind = 'text' | 'place' | 'datetime' | 'choice'

/** One question on a request. `id` keeps a guest's answer with its question when the organizer rewords or moves it. */
export interface RequestQuestion {
  id: string
  label: string
  kind: RequestQuestionKind
  /** A 'choice' question's choices, in order; empty for the others. */
  choices: string[]
  /** The guest may leave it blank ("Guests can skip it"). Otherwise it must be answered. */
  optional: boolean
}

/** Who a request asks: accepted guests (the default) or everyone who signed and wasn't turned down. */
export type RequestAudience = 'accepted' | 'joined'
/** 'scheduled': saved to go out on its `sendOn` day; guests don't see it until then. */
export type RequestStatus = 'scheduled' | 'open' | 'closed'

/** One guest's answers, by question id. A question left blank has no entry. */
export type RequestAnswers = Record<string, string>

/** What the organizer saves when they send or edit a request. */
export interface RequestInput {
  title: string
  note: string
  audience: RequestAudience
  /** Answer by, YYYY-MM-DD. */
  dueDate: string
  /**
   * The day it goes out, YYYY-MM-DD, in the morning on the trip's clock: guests see it and are emailed then. Empty to
   * send it now.
   */
  sendOn: string
  questions: RequestQuestion[]
}

/** One guest a request asks, with their answers once given. */
export interface RequestGuest {
  guestId: string
  guestName: string
  answer: {
    answers: RequestAnswers
    /** Who answered when it wasn't the guest: who looks after them, or an organizer. null when the guest did. */
    answeredByName: string | null
    updatedAt: string
  } | null
}

/** Trip Control's view of a request: its questions and every guest it asks now, waiting ones first. */
export interface TripRequest {
  id: string
  title: string
  note: string
  audience: RequestAudience
  dueDate: string
  questions: RequestQuestion[]
  status: RequestStatus
  /** The day a scheduled request goes out, YYYY-MM-DD; null once sent (or when it went out at once). */
  sendOn: string | null
  createdByName: string
  createdAt: string
  closedAt: string | null
  remindedAt: string | null
  /** The day the answers are (or were) deleted: 30 days after the trip's last day, YYYY-MM-DD. */
  deleteOn: string
  /** When the hourly run deleted the answers; the request is closed then. */
  answersDeletedAt: string | null
  guests: RequestGuest[]
}

/** A request on the signed-in guest's trip page, with a row for them and each traveler they look after. */
export interface MyRequest {
  id: string
  title: string
  note: string
  dueDate: string
  questions: RequestQuestion[]
  status: RequestStatus
  fromName: string
  deleteOn: string
  travelers: {
    guestId: string
    name: string
    /** The signed-in guest's own place; the others are travelers they look after. */
    you: boolean
    answers: RequestAnswers | null
    updatedAt: string | null
  }[]
}

/** A request's answers as one CSV file, built by the API so each download is noted in the trip log. */
export interface RequestExport {
  filename: string
  csv: string
}

// ── Forwarded receipts (issue #12, receipts@) ──────────────────────────────────

/** The part before the @ of a trip's receipts address: 3 to 40 lowercase letters, digits and hyphens. */
export const RECEIPTS_ADDRESS_PATTERN = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/

/** A trip's receipts address, as Trip Control and the trip editor show it. */
export interface TripReceipts {
  /** The part before the @, or null until set. */
  address: string | null
  /** The whole address, when both it and this environment's receipts domain are set. */
  email: string | null
  /** This environment's receipts domain, so the editor can show "@receipts.travel-hq.app" beside the field. */
  domain: string | null
  /** Receiving email is set up here (Resend's receiving key, webhook and domain). */
  on: boolean
  /** Forwarded receipts it couldn't place, oldest first, for the organizer to match to a guest or dismiss. */
  unmatched: ForwardedReceiptItem[]
  /** Other addresses an organizer said belong to a guest, so receipts from them are filed on that guest. */
  senders: RememberedSender[]
}

/** An address an organizer tied to a guest when matching a receipt from it. */
export interface RememberedSender {
  id: string
  guestId: string
  address: string
}

/** A forwarded receipt waiting for an organizer: what was read from it and why it wasn't placed. */
export interface ForwardedReceiptItem {
  id: string
  receivedAt: string
  fromAddress: string | null
  subject: string | null
  /** Why it needs the organizer, in a sentence. */
  reason: string
  amountCents: number | null
  payerName: string
  methodKind: PaymentMethodKind | 'other' | null
  sentOn: string | null
  /** The start of the email's text, to read before matching it. */
  excerpt: string
  /** The guest it most likely is, when there's a good guess (the organizer still picks). */
  suggestedGuestId: string | null
  /** It came from an address nobody on the trip uses, so the organizer can tie that address to the guest. */
  fromStranger: boolean
}

/** Matching a forwarded receipt to a guest: it becomes their reported payment, for the organizer to confirm. */
export interface MatchReceiptInput {
  guestId: string
  /** Whole cents; what the receipt says unless the organizer corrects it. */
  amountCents: number
  /** 'YYYY-MM-DD' */
  sentOn: string
  /** The organizer says the money arrived: confirmed in the same step instead of waiting as reported. */
  confirm: boolean
  /** File later receipts from this receipt's sender on the same guest. */
  remember: boolean
}

/** The forwarded email a payment was read from, as its proof. */
export interface ReceiptProof {
  receivedAt: string
  fromAddress: string | null
  subject: string | null
  /** Resend found the sender's domain vouched for the From address. */
  senderVerified: boolean
  /** The start of the email's text. */
  excerpt: string
}

export const DISMISS_RECEIPT_REASONS = [
  'not_a_payment',
  'already_recorded',
  'not_this_trip',
] as const
export type DismissReceiptReason = (typeof DISMISS_RECEIPT_REASONS)[number]
export const DISMISS_RECEIPT_LABELS: Record<DismissReceiptReason, string> = {
  not_a_payment: 'Not a payment',
  already_recorded: 'Already recorded',
  not_this_trip: 'Not for this trip',
}

export type ForwardedReceiptStatus =
  'received' | 'processing' | 'recorded' | 'unmatched' | 'dismissed' | 'rejected' | 'failed'

/** One email received, as the Admin toolbox lists it: the envelope and what became of it, never its text. */
export interface AdminForwardedReceipt {
  id: string
  receivedAt: string
  toAddress: string | null
  fromAddress: string | null
  subject: string | null
  status: ForwardedReceiptStatus
  tripId: string | null
  tripName: string | null
  senderVerified: boolean
  amountCents: number | null
  reason: string | null
  error: string | null
  attempts: number
  canRunAgain: boolean
}

/** One receipts address a trip has used, for the Admin toolbox: in use, retired (held) or released. */
export interface AdminReceiptsAddress {
  id: string
  address: string
  email: string | null
  tripId: string
  /** The trip's name today; null when the trip was deleted. */
  tripName: string | null
  firstUsedAt: string
  removedAt: string | null
  /** Emails that still arrived at a retired address since it was retired (all refused), and when the last came. */
  receivedSinceRemoval: number
  lastReceivedAt: string | null
  releasedAt: string | null
  releasedBy: string | null
  canRelease: boolean
}

export interface AdminForwardedReceipts {
  on: boolean
  domain: string | null
  emails: AdminForwardedReceipt[]
  addresses: AdminReceiptsAddress[]
}

/**
 * Someone who said "I'm interested" on a trip's save the date (issue #47), as Trip Control lists them. Name, email
 * and phone are the trip's organizers' only: never on the trip page.
 */
export interface InterestedPerson {
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string
  /** ISO time they said they're interested. */
  createdAt: string
  /** They've since signed up for the trip themselves, with the same sign-in. */
  signed: boolean
  /** ISO time they were emailed that sign-ups are open, or null. */
  toldAt: string | null
  /** They used the stop link in an email from this trip, so they get no more emails about it. */
  stopped: boolean
}

/** "I'm interested": the name and phone (the email is their sign-in's). */
export interface InterestInput {
  name: string
  phone: string
}

/** Whether the signed-in person is on a trip's interest list, and since when (ISO time, null when not on it). */
export interface MyInterest {
  onList: boolean
  createdAt: string | null
  /** The name and phone they gave, so signing up later starts with them; empty when not on the list. */
  name: string
  phone: string
}

/** What Trip Control's "Email them" sent: how many people it emailed. */
export interface InterestTold {
  told: number
}

/** "Open sign-ups" on a save the date: the trip as it is now, and how many interested people were emailed. */
export interface OpenSignupsResult {
  trip: OrganizerTrip
  told: number
}

/**
 * Paid features (issue #90). Travel HQ takes no payment for them: the admin gives a person features by email in the
 * Admin toolbox (Manage Memberships), with an optional end date and a note. The app asks one question wherever a
 * feature is used: does this person have it? A new feature adds an entry here and its key to the
 * Membership_features_check constraint (a migration). `built` is false until the feature itself exists, and the
 * screens call it "Coming soon".
 */
export type PaidFeature =
  | 'organizer_link'
  | 'custom_domain'
  | 'room_planner'
  | 'guest_requests'
  | 'gifts'
  | 'home_screen_badge'
  | 'organizer_dates'
  | 'split_payments'
  | 'add_ons'
  | 'your_people'

/**
 * Paid features, in the order the admin sees them. `bucket` groups them in Manage Memberships; it is only a
 * shortcut for ticking several at once, never stored on a membership.
 */
export const PAID_FEATURES: {
  key: PaidFeature
  title: string
  text: string
  bucket: string
  built: boolean
}[] = [
  {
    key: 'organizer_link',
    title: 'Your own organizer link',
    text: 'Your trips live at your own link, like travel-hq.app/yourname, easy to say in the group chat.',
    bucket: 'Branding',
    built: false,
  },
  {
    key: 'custom_domain',
    title: 'Custom domains',
    text: 'Put a trip on its own web address, like staycation.travel-hq.app or a domain you own.',
    bucket: 'Branding',
    built: false,
  },
  {
    key: 'room_planner',
    title: 'Room planner',
    text: 'Lay out the house and drag people onto beds to work out who sleeps where, then apply it to the trip.',
    bucket: 'Planning',
    built: true,
  },
  {
    key: 'guest_requests',
    title: 'Trip Guest Questionnaire',
    text: 'Ask every guest the same questions, like pickup times or what they eat, and see who hasn’t answered.',
    bucket: 'Planning',
    built: true,
  },
  {
    key: 'gifts',
    title: 'Gift a spot',
    text: 'Give someone their spot as a gift: a link they unwrap, nothing to pay, and notes from the crew.',
    bucket: 'Gifts',
    built: true,
  },
  {
    key: 'home_screen_badge',
    title: 'Home Screen badge',
    text: 'Travel HQ’s icon on your phone also counts what needs you on the trips you run, like a payment to confirm, with a notification when something new comes in.',
    bucket: 'Alerts',
    built: true,
  },
  {
    key: 'organizer_dates',
    title: 'Organizer-only key dates',
    text: 'Keep your own to-dos in Key dates, like “Send the rooming list to the villa”: guests never see them, and the reminder comes to you and whoever helps run the trip.',
    bucket: 'Planning',
    built: true,
  },
  {
    key: 'split_payments',
    title: 'Some payments paid a different way',
    text: 'Send some payments to someone else, like the balance straight to the resort: guests see who gets each payment and how to pay them.',
    bucket: 'Payments',
    built: true,
  },
  {
    key: 'add_ons',
    title: 'Add-ons',
    text: 'Offer extras with their own price, like a boat day or an airport transfer: guests pick them, and each one goes on their balance.',
    bucket: 'Payments',
    built: true,
  },
  {
    key: 'your_people',
    title: 'Your people',
    text: 'Everyone from the trips you run in one list, like who came to Aruba and Tulum, and invite them to your next trip in a few taps.',
    bucket: 'People',
    built: true,
  },
]

/** One person's paid features as the admin sets them, found by the email they sign in with. */
export interface Membership {
  email: string
  /** Every feature they get, including those that come with "all" or all of a group. */
  features: PaidFeature[]
  /** Every box was ticked: features added later are on for them too. */
  allFeatures: boolean
  /** Groups whose every box was ticked: features added to them later are on too. */
  allOf: string[]
  /** The last day the features are on (YYYY-MM-DD), or null for no end. */
  endsOn: string | null
  note: string
  /** Whether the end date has passed, so the features are off. */
  ended: boolean
  updatedAt: string
  /** Who last changed it, by name. */
  updatedBy: string
}

/** Someone who has signed in, found by name or email in Manage Memberships' Add a member search. */
export interface MemberCandidate {
  name: string
  /** The email they sign in with, the one a membership is added under. */
  email: string
  /** A short line about them: "Already a member", "Asked for Custom domains", "Runs 2 trips" or "Signed in". */
  hint: string
  /** Already has paid features: shown, but changed in the list instead. */
  isMember: boolean
}

/** The Add a member search's answer: `failed` when the sign-in service couldn't be searched just now. */
export interface MemberSearch {
  people: MemberCandidate[]
  failed: boolean
}

export interface MembershipInput {
  features: PaidFeature[]
  endsOn: string | null
  note: string
  /**
   * Undo only: put back exactly how "all" was saved, instead of working it out from the ticks, so a member saved
   * before "all" existed doesn't become "all" by being undone.
   */
  keep?: { allFeatures: boolean; allOf: string[] }
}

export const MEMBERSHIP_NOTE_MAX = 2000

/** The signed-in person's paid features: which they have, and those to introduce in a popup once. */
export interface MyFeatures {
  features: { key: PaidFeature; has: boolean; endsOn: string | null }[]
  /** Features they have and haven't been shown yet. */
  intros: PaidFeature[]
  /** They own or organize at least one trip: a guest only is never offered paid features (owner's ask, 2026-12-16). */
  runsTrips: boolean
}

/**
 * The room planner (issue #93, a paid feature): a draft of who sleeps where, organizers only. The house is laid out as
 * named parts ("Main floor", "Upstairs, east side"), each a dotted grid holding room tiles (the trip's real rooms) and
 * landmark tiles (a bath, the kitchen). People go on bed spots; a spot holds a name, typed or picked from the trip's
 * people. Nothing reaches a guest until the organizer applies the plan, which moves guests into the rooms they're on.
 */
export const PLAN_CELL_PX = 20
/** A part of the house is at most this many dots wide (about three laptop screens) and this many tall. */
export const PLAN_MAX_COLS = 130
export const PLAN_MAX_ROWS = 80
export const PLAN_MAX_SECTIONS = 12
export const PLAN_MAX_TILES = 150
export const PLAN_NAME_MAX = 60

export const LANDMARK_KINDS = [
  'entry',
  'bath',
  'halfbath',
  'kitchen',
  'dining',
  'living',
  'stairs',
  'hall',
  'outdoor',
  'pool',
  'other',
] as const
export type LandmarkKind = (typeof LANDMARK_KINDS)[number]
export const LANDMARK_LABELS: Record<LandmarkKind, string> = {
  entry: 'Front door',
  bath: 'Full bath',
  halfbath: 'Half bath',
  kitchen: 'Kitchen',
  dining: 'Dining room',
  living: 'Living room',
  stairs: 'Stairs',
  hall: 'Hallway',
  outdoor: 'Deck, porch or balcony',
  pool: 'Pool or hot tub',
  other: 'Something else',
}

/** A floor or part of the house. `beside` starts a new column to the right; otherwise it sits under the part before it. */
export interface PlanSection {
  id: string
  name: string
  beside: boolean
  /** Its size in dots. */
  cols: number
  rows: number
  /** Space above it in dots, so a wing can sit level with the middle of the part beside it (absent: none). */
  down?: number
  /** Stretched across the whole plan below the parts before it, like an outside area (absent: in a column). */
  across?: boolean
}

/** A room (one of the trip's rooms) or a landmark on a part of the house, in dots from its top left. */
export interface PlanTile {
  id: string
  sectionId: string
  roomId: string | null
  /** `turn` is how many quarter turns clockwise its picture has (1–3; absent: none). */
  landmark: { kind: LandmarkKind; label: string; turn?: number } | null
  x: number
  y: number
  w: number
  h: number
  /**
   * A room's places on the plan when the organizer added some past what the room sleeps (owner's decision, 2026-11-21):
   * applying the plan makes the room sleep this many. Absent: what the room sleeps.
   */
  places?: number
}

/** Most places a room can have, on the plan as in the trip editor. */
export const ROOM_MAX_PLACES = 20

/** How many places a room has on the plan: what it sleeps, or more when the organizer added places. */
export const planPlaces = (room: { capacity: number }, tile?: { places?: number }): number =>
  Math.max(room.capacity, Math.min(tile?.places ?? 0, ROOM_MAX_PLACES))

/**
 * One person on one place in a room: `index` counts the room's places in bed order (see `roomSpots`). The name is what
 * the organizer sees; `guestId` or `interestId` says who it was picked from, so applying moves that guest. A typed
 * name has neither and stays in the planner.
 */
export interface PlanSpot {
  roomId: string
  index: number
  name: string
  guestId: string | null
  interestId: string | null
  /** A gift link not claimed yet (issue #124): its person, by the name on the gift, until they claim it. */
  giftId?: string | null
}

export interface RoomPlanLayout {
  sections: PlanSection[]
  tiles: PlanTile[]
  spots: PlanSpot[]
  /** Names typed in but not placed yet, kept so they wait in the side panel. */
  waiting: string[]
}

/** The planner's draft, and when it was last saved (null: never). */
export interface RoomPlan {
  layout: RoomPlanLayout
  updatedAt: string | null
  /** When the organizer last shared the plan with accepted guests (by applying rooms); null while it isn't shared. */
  sharedAt: string | null
  /** Whether accepted guests see who sleeps where on the shared plan; false: everyone sees it with no names. */
  sharedNames: boolean
  /** Whether the trip page shows the shared plan itself, not a button that opens it (owner's decision, 2026-11-28). */
  sharedOpen: boolean
}

/**
 * The floor plan an organizer shared with accepted guests, as they applied it (never the draft). Accepted guests on a
 * bed show as "First L."; anyone else on one (pending, the Interested list, a typed name) is taken, with no name. No
 * prices. Only on the join page, for an accepted guest, when the organizer shares it.
 */
export interface SharedRoomPlan {
  sharedAt: string
  sections: PlanSection[]
  tiles: SharedPlanTile[]
  /** Shown on the trip page itself, under Rooms, instead of behind "View full floor plan" (owner's decision, 2026-11-28). */
  open: boolean
}

export interface SharedPlanTile {
  id: string
  sectionId: string
  x: number
  y: number
  w: number
  h: number
  landmark: PlanTile['landmark']
  /** A room's name, beds and each place on them; null for a landmark. */
  room: {
    name: string
    bedTypes: BedType[]
    places: (RoomSpot & {
      /** "First L." for an accepted guest; null for a free place or a taken one. */
      name: string | null
      taken: boolean
      /** The guest reading it, or a traveler they look after. */
      you: boolean
    })[]
  } | null
}

/** One place to sleep in a room: which bed (null: a place the beds don't cover, like a floor mattress) and where on it. */
export interface RoomSpot {
  index: number
  bed: number | null
  /** 0 for the first person on the bed, 1 for the second; on a bunk, 0 is the top. */
  slot: number
}

/**
 * The places a room has, in bed order: every place on every bed (two on a bed that sleeps two), so the organizer can
 * put someone on the bed they mean, then plain places for what the beds don't cover. A room may have more bed places
 * than it sleeps; the planner counts the people in it against what it sleeps.
 */
export function roomSpots(room: { bedTypes: BedType[]; capacity: number }): RoomSpot[] {
  const spots: RoomSpot[] = []
  room.bedTypes.forEach((b, bed) => {
    for (let slot = 0; slot < BED_LABELS[b].sleeps; slot++)
      spots.push({ index: spots.length, bed, slot })
  })
  while (spots.length < room.capacity) spots.push({ index: spots.length, bed: null, slot: 0 })
  return spots
}

/** Applying the plan: whether to email the guests who move their new room. */
export interface ApplyRoomPlanInput {
  email: boolean
  /** When the draft the organizer looked at was saved: Apply refuses if it has changed since. */
  draftAt: string
  /** Show the plan, as applied now, to accepted guests; false stops showing it. */
  share: boolean
}

/** What applying the plan would do, or did: each guest who changes room and what their room price does. */
export interface RoomPlanMove {
  guestId: string
  name: string
  fromRoom: string | null
  /** The room they move to; null when the plan has them on no bed, which takes them out of their room. */
  toRoom: string | null
  toRoomId: string | null
  /** Positive: a charge onto their balance; negative: a credit; 0: same price, or they haven't signed. */
  priceDiffCents: number
  /** The guest picked their room themselves when they joined, and this replaces it. */
  replacesOwnPick: boolean
}

export interface RoomPlanApplyResult {
  moved: number
  emailed: number
  /** Guests whose room price change couldn't go onto their balance (Trip Control asks about it). */
  needsLook: string[]
}

/**
 * The little formatting organizers can use in their own text ("About the trip", sections and announcements): lines that start
 * with "- " or "1. " become lists, **bold**, *italic* and [a link](https://…). Every line break stays as typed, so
 * text written before formatting existed looks the same. Nothing else is read as formatting (no headings, pictures or
 * HTML), and the result is plain data that the page
 * (components/RichText.tsx) and announcement emails (messaging/rich-text-email.ts) draw themselves, never raw HTML.
 */

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; children: Inline[] }
  | { kind: 'italic'; children: Inline[] }
  | { kind: 'link'; href: string; children: Inline[] }

/** `tight`: it follows the block before with no blank line between (a list right under "Bring:"). */
export type RichBlock = { tight: boolean } & (
  | { kind: 'paragraph'; lines: Inline[][] }
  | { kind: 'bullets'; items: Inline[][] }
  | { kind: 'numbers'; start: number; items: Inline[][] }
)

const BULLET = /^\s*[-*•]\s+(.*)$/
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.*)$/

/** The text's paragraphs and lists, in order. Blank lines separate paragraphs. */
export function parseRichText(text: string): RichBlock[] {
  const blocks: RichBlock[] = []
  let last: RichBlock | undefined
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const bullet = BULLET.exec(line)
    const number = bullet ? null : NUMBER.exec(line)
    if (bullet) {
      if (last?.kind !== 'bullets')
        blocks.push((last = { kind: 'bullets', tight: !!last, items: [] }))
      last.items.push(parseInline(bullet[1]))
    } else if (number) {
      if (last?.kind !== 'numbers')
        blocks.push(
          (last = { kind: 'numbers', tight: !!last, start: Number(number[1]), items: [] })
        )
      last.items.push(parseInline(number[2]))
    } else if (!line.trim()) {
      last = undefined
    } else {
      if (last?.kind !== 'paragraph')
        blocks.push((last = { kind: 'paragraph', tight: !!last, lines: [] }))
      last.lines.push(parseInline(line))
    }
  }
  return blocks
}

// A link, then **bold**, then *italic*. Bold and italic need a character other than a space just inside each star,
// so "5* hotel and 4* resort" stays as typed. A link's words can't hold "[" and its address can't hold "(" or ")",
// so a line full of brackets is read in one pass rather than rescanned from every "[".
const INLINE =
  /\[([^[\]\n]+)\]\(([^()\s]+)\)|\*\*(?=\S)(.+?)(?<=\S)\*\*|\*(?=[^\s*])(.+?)(?<=[^\s*])\*/

/** Only web, email and phone links; anything else stays as the text it was typed as. */
export function safeHref(href: string): string | null {
  return /^(https?:\/\/|mailto:|tel:)/i.test(href) ? href : null
}

export function parseInline(text: string): Inline[] {
  const out: Inline[] = []
  let rest = text
  for (let m = INLINE.exec(rest); m; m = INLINE.exec(rest)) {
    if (m.index > 0) out.push({ kind: 'text', text: rest.slice(0, m.index) })
    const [whole, label, href, bold, italic] = m
    if (label !== undefined) {
      const safe = safeHref(href)
      out.push(
        safe
          ? { kind: 'link', href: safe, children: parseInline(label) }
          : { kind: 'text', text: whole }
      )
    } else if (bold !== undefined) out.push({ kind: 'bold', children: parseInline(bold) })
    else out.push({ kind: 'italic', children: parseInline(italic) })
    rest = rest.slice(m.index + whole.length)
  }
  if (rest) out.push({ kind: 'text', text: rest })
  return out
}
