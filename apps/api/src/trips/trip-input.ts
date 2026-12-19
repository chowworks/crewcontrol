import { BadRequestException } from '@nestjs/common'
import { isPhotoRef, photoBucket } from '../photos/photo-bucket'
import {
  HIGHLIGHT_ICONS,
  BED_TYPES,
  DEFAULT_TIME_ZONE,
  DEFAULT_TRIP_OPTIONS,
  MAX_SECTION_PHOTOS,
  MAX_TRIP_PHOTOS,
  MAX_TRIP_ROOMS,
  MAX_TRIP_SECTIONS,
  MAX_ADD_ONS,
  MAX_DAY_PHOTOS,
  MAX_DAY_PLANS,
  MAX_ITINERARY_DAYS,
  EMPTY_ITINERARY,
  knownTimeZone,
  type ItineraryDay,
  type ItineraryShareInput,
  type SavedItineraryInput,
  type TripItinerary,
  type HighlightIcon,
  type TripHighlight,
  type TripInput,
  type TripOptions,
  type TripKeyDate,
  type TripPhoto,
  type TripRoom,
  type TripSection,
  type TripAddOn,
  type AddOnPick,
  type BedType,
  type ClaimInput,
  type SignNowInput,
  type GuestUpdate,
  type JoinInput,
  type JoinMode,
  DISMISS_RECEIPT_REASONS,
  PAID_FEATURES,
  PAYMENT_METHOD_KINDS,
  usedForPayment,
  REMIND_DAYS,
  type BalanceAdjustmentInput,
  type GiftInput,
  type GiftOccasion,
  GIFT_OCCASIONS,
  type DismissReceiptReason,
  type MatchReceiptInput,
  type ExpenseInput,
  type PaymentDecision,
  type PaymentLog,
  type PaymentMethod,
  type PaidFeature,
  type PaymentMethodKind,
  type PaymentReport,
  type SystemSettings,
  type OrganizerRequestInput,
  type TripPersonInput,
  type TripRole,
} from './trip-types'

const DATE = /^\d{4}-\d{2}-\d{2}$/

export type Body = Record<string, unknown>

export function fail(message: string): never {
  throw new BadRequestException(message)
}

export function text(body: Body, key: string, max: number, required = true): string {
  const value = body[key]
  if (typeof value !== 'string') fail(`${key} must be text`)
  const trimmed = value.trim()
  if (required && !trimmed) fail(`${key} is required`)
  if (trimmed.length > max) fail(`${key} must be at most ${max} characters`)
  return trimmed
}

function date(body: Body, key: string): string {
  const value = text(body, key, 10)
  if (!DATE.test(value) || Number.isNaN(Date.parse(value)))
    fail(`${key} must be a date (YYYY-MM-DD)`)
  return value
}

export function int(body: Body, key: string, min: number, max: number): number {
  const value = body[key]
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    fail(`${key} must be a whole number from ${min} to ${max}`)
  return value
}

export function bool(body: Body, key: string): boolean {
  const value = body[key]
  if (typeof value !== 'boolean') fail(`${key} must be true or false`)
  return value
}

export function list(body: Body, key: string, max: number): Body[] {
  const value = body[key]
  if (!Array.isArray(value)) fail(`${key} must be a list`)
  if (value.length > max) fail(`A trip can have at most ${max} ${key}`)
  return value.map((item) =>
    item && typeof item === 'object' ? (item as Body) : fail(`${key} has a bad entry`)
  )
}

function photo(item: Body): TripPhoto {
  const given = text(item, 'url', 2000)
  // The editor sends back the signed links it was given; the trip keeps the photo's reference, not the link.
  const url = isPhotoRef(given) ? given : (photoBucket()?.refFrom(given) ?? given)
  if (!isPhotoRef(url) && !/^(https?:\/\/|\/(?!\/))/.test(url))
    fail('A photo URL must start with http(s):// or /')
  return { url, caption: text(item, 'caption', 120, false) }
}

function highlight(item: Body): TripHighlight {
  const icon = item.icon
  if (!HIGHLIGHT_ICONS.includes(icon as HighlightIcon))
    fail(`icon must be one of ${HIGHLIGHT_ICONS.join(', ')}`)
  return {
    title: text(item, 'title', 60),
    detail: text(item, 'detail', 160, false),
    icon: icon as HighlightIcon,
  }
}

/** One of the organizer's own sections (issue #85): a title, text, photos and who sees it. */
function section(item: Body): TripSection {
  if (Array.isArray(item.photos) && item.photos.length > MAX_SECTION_PHOTOS)
    fail(`A section can have at most ${MAX_SECTION_PHOTOS} photos`)
  const photos = list(item, 'photos', MAX_SECTION_PHOTOS)
  return {
    title: text(item, 'title', 60),
    body: text(item, 'body', 2000, false),
    photos: photos.map(photo),
    acceptedOnly: item.acceptedOnly === undefined ? false : bool(item, 'acceptedOnly'),
  }
}

/** One day of an itinerary (issue #174): an optional title, its plans (an optional time and a line) and photos. */
function itineraryDay(item: Body): ItineraryDay {
  if (Array.isArray(item.photos) && item.photos.length > MAX_DAY_PHOTOS)
    fail(`A day can have at most ${MAX_DAY_PHOTOS} photos`)
  if (Array.isArray(item.plans) && item.plans.length > MAX_DAY_PLANS)
    fail(`A day can have at most ${MAX_DAY_PLANS} plans`)
  return {
    title: text(item, 'title', 60, false),
    plans: list(item, 'plans', MAX_DAY_PLANS).map((p) => ({
      time: text(p, 'time', 20, false),
      text: text(p, 'text', 200),
    })),
    photos: list(item, 'photos', MAX_DAY_PHOTOS).map(photo),
  }
}

function itineraryDays(body: Body): ItineraryDay[] {
  if (Array.isArray(body.days) && body.days.length > MAX_ITINERARY_DAYS)
    fail(`An itinerary can have at most ${MAX_ITINERARY_DAYS} days`)
  return list(body, 'days', MAX_ITINERARY_DAYS).map(itineraryDay)
}

/** A trip's itinerary; older editors send none, and the trip then has none. */
function itinerary(raw: unknown): TripItinerary {
  if (raw === undefined) return EMPTY_ITINERARY
  if (!raw || typeof raw !== 'object') fail('itinerary must be an object')
  const body = raw as Body
  return { acceptedOnly: bool(body, 'acceptedOnly'), days: itineraryDays(body) }
}

/** An itinerary an organizer saves to their own list (issue #174): a name and its days. */
export function parseSavedItinerary(raw: unknown): SavedItineraryInput {
  if (!raw || typeof raw !== 'object') fail('Expected an itinerary')
  const body = raw as Body
  const days = itineraryDays(body)
  if (days.length === 0) fail('An itinerary needs at least one day')
  return { title: text(body, 'title', 80), days }
}

/** Who an itinerary is shared with: another organizer, by email (owner's decision, 2026-12-18). */
export function parseItineraryShare(raw: unknown): ItineraryShareInput {
  return { email: parseItineraryEmail(raw), managed: (raw as Body).managed === true }
}

/** The email an itinerary is shared with, or stops being shared with. */
export function parseItineraryEmail(raw: unknown): string {
  if (!raw || typeof raw !== 'object') fail('Expected an email')
  const email = text(raw as Body, 'email', 254).toLowerCase()
  if (!EMAIL.test(email)) fail('Enter an email address')
  return email
}

function paymentMethod(item: Body, installmentCount: number): PaymentMethod {
  const kind = item.kind
  if (!PAYMENT_METHOD_KINDS.some((k) => k.kind === kind))
    fail(
      `A payment method's kind must be one of ${PAYMENT_METHOD_KINDS.map((k) => k.kind).join(', ')}`
    )
  const custom = kind === 'custom'
  return {
    kind: kind as PaymentMethodKind,
    label: custom ? text(item, 'label', 40) : '',
    // A custom method may be just its name ("Pay in person").
    handle: text(item, 'handle', 120, !custom),
    ...usedFor(item, installmentCount),
    ...optional(item, 'note', 1000),
    ...optional(item, 'payee', 60),
  }
}

/** An optional line of text, left out when empty so a way without it is stored as before. */
function optional<K extends 'note' | 'payee'>(item: Body, key: K, max: number) {
  if (item[key] === undefined || item[key] === null) return {}
  const value = text(item, key, max, false)
  return value ? { [key]: value } : {}
}

/**
 * Which payments a way to pay is for (issue #154): whole numbers from 1 to the number of payments, each once. Left out
 * when it's every payment, so a trip that never splits is stored as before.
 */
function usedFor(item: Body, installmentCount: number): { usedFor?: number[] } {
  const raw = item.usedFor
  if (raw === undefined || raw === null) return {}
  if (!Array.isArray(raw)) fail('usedFor must be a list of payment numbers')
  const numbers = [...new Set(raw as unknown[])]
  if (
    numbers.some(
      (n) => !Number.isInteger(n) || (n as number) < 1 || (n as number) > installmentCount
    )
  )
    fail(`usedFor must list payments from 1 to ${installmentCount}`)
  if (numbers.length === 0) fail('Tick at least one payment for each way to pay')
  return numbers.length === installmentCount
    ? {}
    : { usedFor: (numbers as number[]).sort((a, b) => a - b) }
}

/** Every payment needs at least one way to pay, once the trip lists any. */
function everyPaymentPayable(methods: PaymentMethod[], installmentCount: number) {
  if (methods.length === 0) return
  for (let n = 1; n <= installmentCount; n++)
    if (!methods.some((m) => !m.usedFor || m.usedFor.includes(n)))
      fail(`Payment ${n} has no way to pay`)
  // Each payment goes to one place (the organizer or someone else), so all of its ways name the same payee.
  for (let n = 1; n <= installmentCount; n++) {
    const to = new Set(methods.filter((m) => usedForPayment(m, n)).map((m) => m.payee ?? ''))
    if (to.size > 1) fail(`Payment ${n} goes to more than one place`)
  }
}

/** Days before a date to remind guests: one of REMIND_DAYS, or null for no reminder. */
function remindDays(body: Body, key: string): number | null {
  const days = body[key]
  if (days === undefined || days === null) return null
  if (!REMIND_DAYS.includes(days as (typeof REMIND_DAYS)[number]))
    fail(`${key} must be one of ${REMIND_DAYS.join(', ')}`)
  return days as number
}

function keyDate(item: Body): TripKeyDate {
  const d: TripKeyDate = { date: date(item, 'date'), label: text(item, 'label', 160) }
  // The reminder setting is kept only when set, so a date without one stays as it was.
  const days = remindDays(item, 'remindDaysBefore')
  if (days !== null) d.remindDaysBefore = days
  // Only organizers see it (issue #117): kept only when ticked, so other dates stay as they were.
  if (item.organizersOnly !== undefined && bool(item, 'organizersOnly')) d.organizersOnly = true
  return d
}

/**
 * The dates a save ticks "Only organizers" on that weren't ticked before (same date and words), which need the paid
 * feature (issue #117). Dates ticked already stay as they are when the trip loses it, so they never reach guests.
 */
export function newOrganizerOnlyDates(before: TripKeyDate[], after: TripKeyDate[]): TripKeyDate[] {
  const had = new Set(before.filter((k) => k.organizersOnly).map((k) => `${k.date} ${k.label}`))
  return after.filter((k) => k.organizersOnly && !had.has(`${k.date} ${k.label}`))
}

/** An add-on's id, as the editor makes them: letters, digits, - and _. */
const ADD_ON_ID = /^[A-Za-z0-9_-]{1,40}$/

/** One add-on (issue #14): a name, a price above $0, an optional limit and an optional last day. */
function addOn(item: Body): TripAddOn {
  const id = item.id
  if (typeof id !== 'string' || !ADD_ON_ID.test(id)) fail('Each add-on needs an id')
  return {
    id,
    name: text(item, 'name', 60),
    priceCents: cents(item, 'priceCents'),
    limit: item.limit === null || item.limit === undefined ? null : int(item, 'limit', 1, 500),
    lastDay: item.lastDay === null || item.lastDay === undefined ? null : date(item, 'lastDay'),
  }
}

/** The trip's add-ons: none from older editors, at most MAX_ADD_ONS, each id once. */
function addOns(body: Body): TripAddOn[] {
  if (body.addOns === undefined) return []
  const out = list(body, 'addOns', MAX_ADD_ONS).map(addOn)
  if (new Set(out.map((a) => a.id)).size !== out.length) fail('Each add-on needs its own id')
  return out
}

/** The first payment the organizer set, or null for an even split (and always with one payment). */
function firstPayment(body: Body, installmentCount: number, priceCents: number): number | null {
  if (body.firstPaymentCents === undefined || body.firstPaymentCents === null) return null
  const cents = int(body, 'firstPaymentCents', 1, 100_000_00)
  if (installmentCount <= 1) return null
  if (cents > priceCents) fail('The first payment can’t be more than the price')
  return cents
}

/**
 * A custom plan's shares (issue #65): one whole number per installment, or null (none sent, or one payment). It
 * replaces a first payment.
 */
function paymentShares(body: Body, installmentCount: number): number[] | null {
  const raw = body.paymentShares
  if (raw === undefined || raw === null || installmentCount <= 1) return null
  if (!Array.isArray(raw) || raw.length !== installmentCount)
    fail('paymentShares must give one share per installment')
  return raw.map((v) =>
    Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100_000_00
      ? (v as number)
      : fail('Each payment’s share must be a whole number above 0')
  )
}

/** The installments' due dates: none, or one per installment, each on or after the one before. */
function dueDates(body: Body, installmentCount: number): string[] {
  const raw = body.paymentDueDates
  if (raw === undefined) return []
  if (!Array.isArray(raw)) fail('paymentDueDates must be a list')
  const dates = raw.map((d) =>
    typeof d === 'string' && DATE.test(d) && !Number.isNaN(Date.parse(d))
      ? d
      : fail('Each due date must be a date (YYYY-MM-DD)')
  )
  if (dates.length > 0 && dates.length !== installmentCount)
    fail('Give a due date for each installment')
  if (dates.some((d, i) => i > 0 && d < dates[i - 1]))
    fail('Each installment must be due on or after the one before')
  return dates
}

/** Checks a trip body from the organizer editor and returns it cleaned up, or throws a 400 naming the problem. */
export function parseTripInput(raw: unknown): TripInput {
  if (!raw || typeof raw !== 'object') fail('Expected a trip')
  const body = raw as Body
  const startDate = date(body, 'startDate')
  const endDate = date(body, 'endDate')
  if (endDate < startDate) fail('endDate must be on or after startDate')
  const installmentCount = int(body, 'installmentCount', 1, 24)
  const shares = paymentShares(body, installmentCount)
  const costPerPersonCents = int(body, 'costPerPersonCents', 0, 100_000_00)
  const maxGuests =
    body.maxGuests === null || body.maxGuests === undefined ? null : int(body, 'maxGuests', 1, 200)
  const joinMode = body.joinMode === undefined ? 'accept_first' : body.joinMode
  const refundPolicy = body.refundPolicy === undefined ? 'spot_filled' : body.refundPolicy
  if (refundPolicy !== 'spot_filled' && refundPolicy !== 'first_payment_kept')
    fail('refundPolicy must be spot_filled or first_payment_kept')
  if (!JOIN_MODES.includes(joinMode as JoinMode))
    fail('joinMode must be accept_first, pay_first or first_come')
  // Older editors send nothing: those trips collect payments.
  const collectsPayments =
    body.collectsPayments === undefined ? true : bool(body, 'collectsPayments')
  // Paying first needs a payment (issue #153).
  if (!collectsPayments && joinMode === 'pay_first')
    fail('A trip that doesn’t collect payments can’t have guests pay first')
  const photos = list(body, 'photos', MAX_TRIP_PHOTOS).map(photo)
  // Older editors send no sections; the trip then has none.
  const sections =
    body.sections === undefined ? [] : list(body, 'sections', MAX_TRIP_SECTIONS).map(section)
  const plan = itinerary(body.itinerary)
  // One limit for the whole trip, the sections' and itinerary's photos included (owner's decision, 2026-11-15).
  if (
    photos.length +
      sections.reduce((n, s) => n + s.photos.length, 0) +
      plan.days.reduce((n, d) => n + d.photos.length, 0) >
    MAX_TRIP_PHOTOS
  )
    fail(
      `A trip can have at most ${MAX_TRIP_PHOTOS} photos, its sections' and itinerary's included`
    )
  const paymentMethods =
    body.paymentMethods === undefined
      ? []
      : list(body, 'paymentMethods', 8).map((m) => paymentMethod(m, installmentCount))
  everyPaymentPayable(paymentMethods, installmentCount)
  return {
    name: text(body, 'name', 80),
    destination: text(body, 'destination', 80),
    startDate,
    endDate,
    organizerName: text(body, 'organizerName', 60),
    description: text(body, 'description', 2000, false),
    costPerPersonCents,
    installmentCount,
    paymentDueDates: dueDates(body, installmentCount),
    // No payments, no payment reminders (issue #153).
    paymentReminderDays: collectsPayments ? remindDays(body, 'paymentReminderDays') : null,
    firstPaymentCents: shares ? null : firstPayment(body, installmentCount, costPerPersonCents),
    paymentShares: shares,
    galleryTitle: text(body, 'galleryTitle', 40, false) || 'Photos',
    showGuestNames: bool(body, 'showGuestNames'),
    paymentMethods,
    paymentInstructions: text(body, 'paymentInstructions', 1000, false),
    published: bool(body, 'published'),
    photos,
    highlights: list(body, 'highlights', 8).map(highlight),
    keyDates: list(body, 'keyDates', 20)
      .map(keyDate)
      .sort((a, b) => a.date.localeCompare(b.date)),
    sections,
    // No payments, no add-ons (issue #153).
    addOns: collectsPayments ? addOns(body) : [],
    itinerary: plan,
    maxGuests,
    joinMode: joinMode as JoinMode,
    refundPolicy,
    collectsPayments,
    options: parseOptions(body.options),
    saveTheDate: body.saveTheDate === undefined ? false : bool(body, 'saveTheDate'),
    timeZone: timeZoneOf(body.timeZone),
    joinClosesAt: joinClosesAtOf(body.joinClosesAt, startDate),
    // The zone the closing time is on (owner's decision, 2026-12-18); none without a closing time.
    joinClosesZone:
      joinClosesAtOf(body.joinClosesAt, startDate) === null ||
      body.joinClosesZone === undefined ||
      body.joinClosesZone === null ||
      body.joinClosesZone === ''
        ? null
        : timeZoneOf(body.joinClosesZone),
  }
}

/**
 * When joining closes (issue #182): a date and time on the trip's clock, 'YYYY-MM-DDTHH:MM', before the trip's first
 * day (joining closes then anyway, issue #88); none when not given. It may already have passed: that closes joining now.
 */
function joinClosesAtOf(raw: unknown, startDate: string): string | null {
  if (raw === undefined || raw === null || raw === '') return null
  if (
    typeof raw !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw) ||
    Number.isNaN(Date.parse(`${raw}:00Z`))
  )
    fail('joinClosesAt must be a date and time, like 2027-03-01T17:00')
  if (raw.slice(0, 10) >= startDate) fail('Joining must close before the trip’s first day')
  return raw
}

/** The trip's own clock (issue #88): a time zone the server knows; New York time when none is given. */
function timeZoneOf(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_TIME_ZONE
  if (typeof raw !== 'string' || raw.length > 64 || !knownTimeZone(raw))
    fail('timeZone must be a time zone, like America/New_York')
  return raw
}

/** The trip's options: known keys only, each checked; a missing one takes its default. */
export function parseOptions(raw: unknown): TripOptions {
  if (raw === undefined || raw === null) return { ...DEFAULT_TRIP_OPTIONS }
  if (typeof raw !== 'object' || Array.isArray(raw)) fail('options must be an object')
  const body = raw as Body
  const flag = (
    key:
      | 'roomChoice'
      | 'roomRequired'
      | 'vendorCosts'
      | 'confirmReceipts'
      | 'lateNudges'
      | 'joinNudges'
  ) => (body[key] === undefined ? DEFAULT_TRIP_OPTIONS[key] : bool(body, key))
  const roomChoice = flag('roomChoice')
  return {
    roomChoice,
    roomRequired: roomChoice && flag('roomRequired'),
    signupNote: body.signupNote === undefined ? '' : text(body, 'signupNote', 500, false),
    vendorCosts: flag('vendorCosts'),
    costSplit:
      body.costSplit === undefined
        ? DEFAULT_TRIP_OPTIONS.costSplit
        : body.costSplit === 'even' || body.costSplit === 'room' || body.costSplit === 'set'
          ? body.costSplit
          : fail('costSplit must be even, room or set'),
    ownPartCents: body.ownPartCents === undefined ? 0 : int(body, 'ownPartCents', 0, 10_000_000),
    splitGuests:
      body.splitGuests === undefined || body.splitGuests === null
        ? null
        : int(body, 'splitGuests', 1, 1000),
    confirmReceipts: flag('confirmReceipts'),
    waitlistBufferPercent: waitlistBufferOf(body.waitlistBufferPercent),
    lateNudges: flag('lateNudges'),
    joinNudges: flag('joinNudges'),
  }
}

/** A trip's own waitlist buffer (issue #141): a whole percent from 0 to 100, or null for System Settings'. */
export function waitlistBufferOf(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 100)
    fail('waitlistBufferPercent must be a whole number from 0 to 100, or null')
  return raw
}

const JOIN_MODES: JoinMode[] = ['accept_first', 'pay_first', 'first_come']

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * The trip link the organizer chose (`/t/<slug>`), or undefined to keep the current one (or generate one for a
 * new trip). Lowercase letters, numbers and single hyphens, 3 to 60 characters.
 */
export function parseSlug(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const value = (raw as Body).slug
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string') fail('The trip link must be text')
  const slug = value.trim().toLowerCase()
  if (slug.length < 3 || slug.length > 60) fail('The trip link must be 3 to 60 characters')
  if (!SLUG.test(slug))
    fail('The trip link can use only letters, numbers and single hyphens, like mv-2027')
  return slug
}

/** Checks the room list from the Trip Control panel, in the organizer's order. */
export function parseRooms(raw: unknown): TripRoom[] {
  if (!raw || typeof raw !== 'object') fail('Expected rooms')
  return list(raw as Body, 'rooms', MAX_TRIP_ROOMS).map((item) => {
    const id = typeof item.id === 'string' && item.id ? item.id : undefined
    const capacity = int(item, 'capacity', 1, 20)
    const bedTypes = item.bedTypes === undefined ? [] : item.bedTypes
    if (
      !Array.isArray(bedTypes) ||
      bedTypes.length > 8 ||
      bedTypes.some((b) => !BED_TYPES.includes(b as BedType))
    )
      fail(`bedTypes must be a list of up to 8 of ${BED_TYPES.join(', ')}`)
    // A room is priced and planned for the people it sleeps (owner's decision, 2026-11-21): "Priced for" is gone, and
    // whatever is sent for it is ignored.
    const minPeople = 1
    // A room's own price (issue #30); none, or null, and it costs the trip's price.
    const priceCents =
      item.priceCents === undefined || item.priceCents === null
        ? null
        : int(item, 'priceCents', 1, 10_000_000)
    // "Room to myself" (owner's decision, 2026-11-21): only a room that sleeps 2 offers it; elsewhere it's dropped.
    const wholeRoomExtraCents =
      capacity !== 2 || item.wholeRoomExtraCents === undefined || item.wholeRoomExtraCents === null
        ? null
        : int(item, 'wholeRoomExtraCents', 1, 10_000_000)
    return {
      ...(id ? { id } : {}),
      name: text(item, 'name', 60),
      beds: text(item, 'beds', 120, false),
      capacity,
      bedTypes: bedTypes as BedType[],
      minPeople,
      priceCents,
      wholeRoomExtraCents,
    }
  })
}

// Domain parts split at each dot, so no two parts of the pattern can match the same text (no slow backtracking).
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/

/** "  Jordan   Price " → "jordan price": how a typed signature is compared with the name on the form. */
export const sameName = (a: string, b: string): boolean =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()

/** An organizer saying "I'm going too" on Trip Control (issue #53): their name, phone and email as a guest's. */
export function parseOrganizerGoing(raw: unknown): {
  name: string
  phone: string
  email: string
  roomId: string | null
} {
  if (!raw || typeof raw !== 'object') fail('Send the form as JSON')
  const body = raw as Body
  const name = text(body, 'name', 120)
  const phone = text(body, 'phone', 40)
  if (phone.replace(/\D/g, '').length < 7) fail('Phone must be a phone number')
  const email = text(body, 'email', 254)
  if (!EMAIL.test(email)) fail('Email must be an email address')
  // The room they take, as a guest picks one when joining; none to pick later.
  const roomId = typeof body.roomId === 'string' && body.roomId ? body.roomId : null
  return { name, phone, email: email.toLowerCase(), roomId }
}

/**
 * Checks a join from the join page: the guest's details and their signature. Messages say what to fix, because the
 * page shows them as they are.
 */
export function parseJoin(raw: unknown): JoinInput {
  if (!raw || typeof raw !== 'object') fail('Send the form as JSON')
  const body = raw as Body
  const name = text(body, 'name', 120)
  const phone = text(body, 'phone', 40)
  if (phone.replace(/\D/g, '').length < 7) fail('Phone must be a phone number')
  const email = text(body, 'email', 254)
  if (!EMAIL.test(email)) fail('Email must be an email address')
  const roomId = typeof body.roomId === 'string' && body.roomId ? body.roomId : null
  const roomNote = body.roomNote === undefined ? '' : text(body, 'roomNote', 200, false)
  // Signing up someone else, the signer types their own name, not the traveler's.
  const onBehalf = body.onBehalf === undefined ? false : bool(body, 'onBehalf')
  // A trip that doesn't collect payments has no agreement (issue #153): the join page sends no signature, and the
  // server refuses a join without one on a trip that has an agreement.
  const signing = body.agreementHash !== undefined
  const typedName = signing ? text(body, 'typedName', 120) : ''
  if (signing && !onBehalf && !sameName(typedName, name))
    fail('Type your full name exactly as you wrote it above')
  if (signing && body.agreed !== true) fail('Tick “I agree” to sign')
  const agreementHash = signing ? text(body, 'agreementHash', 64) : ''
  const termsVersion = body.termsVersion === undefined ? undefined : text(body, 'termsVersion', 64)
  if (termsVersion !== undefined && body.termsAgreed !== true)
    fail('Tick the box to agree to Travel HQ’s Terms of Use')
  return {
    name,
    phone,
    email: email.toLowerCase(),
    roomId,
    roomNote,
    ...(roomId && body.wholeRoom === true ? { wholeRoom: true } : {}),
    typedName: typedName.replace(/\s+/g, ' '),
    agreed: signing,
    agreementHash,
    ...(termsVersion === undefined ? {} : { termsVersion, termsAgreed: true }),
    ...(onBehalf ? { onBehalf: true } : {}),
    ...(typeof body.gift === 'string' && GIFT_TOKEN.test(body.gift) ? { gift: body.gift } : {}),
    ...(Array.isArray(body.addOnIds) && body.addOnIds.length > 0
      ? { addOnIds: addOnIdsIn(body.addOnIds) }
      : {}),
  }
}

/** The add-ons picked on the join form: ids, each once. */
function addOnIdsIn(raw: unknown[]): string[] {
  if (raw.length > MAX_ADD_ONS) fail('Too many add-ons')
  const ids = raw.map((id) =>
    typeof id === 'string' && ADD_ON_ID.test(id) ? id : fail('Pick add-ons from the list')
  )
  return [...new Set(ids)]
}

/** A gift link's secret: letters, digits, - and _ (newGiftToken). */
export const GIFT_TOKEN = /^[A-Za-z0-9_-]{16,64}$/

/** An organizer giving a spot as a gift (issue #124): who it's for, a note, the occasion, and who may claim it. */
export function parseGift(raw: unknown): GiftInput {
  if (!raw || typeof raw !== 'object') fail('Send the gift as JSON')
  const body = raw as Body
  const name = text(body, 'name', 60)
  const note = body.note === undefined ? '' : text(body, 'note', 500, false)
  if (!GIFT_OCCASIONS.includes(body.occasion as GiftOccasion))
    fail('occasion must be birthday, celebration or just_because')
  const surprise = bool(body, 'surprise')
  const notesOn = body.notesOn === undefined ? true : bool(body, 'notesOn')
  let email: string | null = null
  if (body.email !== null && body.email !== undefined && body.email !== '') {
    email = text(body, 'email', 254)
    if (!EMAIL.test(email)) fail('Enter an email address')
  }
  return {
    name,
    note,
    occasion: body.occasion as GiftOccasion,
    surprise,
    email: email?.toLowerCase() ?? null,
    notesOn,
  }
}

/** Signing the agreement on a spot taken as an organizer (Guest.mustSign): their name is checked against the spot's. */
export function parseSignNow(raw: unknown): SignNowInput {
  if (!raw || typeof raw !== 'object') fail('Send the form as JSON')
  const body = raw as Body
  const typedName = text(body, 'typedName', 120)
  if (body.agreed !== true) fail('Tick “I agree” to sign')
  const agreementHash = text(body, 'agreementHash', 64)
  const termsVersion = body.termsVersion === undefined ? undefined : text(body, 'termsVersion', 64)
  if (termsVersion !== undefined && body.termsAgreed !== true)
    fail('Tick the box to agree to Travel HQ’s Terms of Use')
  return {
    typedName: typedName.replace(/\s+/g, ' '),
    agreed: true,
    agreementHash,
    ...(termsVersion === undefined ? {} : { termsVersion, termsAgreed: true }),
  }
}

/** Taking over a place someone signed you up with: the Terms of Use version ticked, when asked. */
export function parseClaim(raw: unknown): ClaimInput {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Body
  if (body.termsVersion === undefined) return {}
  const termsVersion = text(body, 'termsVersion', 64)
  if (body.termsAgreed !== true) fail('Tick the box to agree to Travel HQ’s Terms of Use')
  return { termsVersion, termsAgreed: true }
}

/** "Jordan Price" → ["Jordan", "Price"]; everything after the first word is the last name. */
export function splitName(name: string): [string, string] {
  const [first, ...rest] = name.trim().split(/\s+/)
  return [first, rest.join(' ')]
}

export function parseGuestUpdate(raw: unknown): GuestUpdate {
  if (!raw || typeof raw !== 'object') fail('Expected a guest update')
  const body = raw as Body
  const update: GuestUpdate = {}
  if (body.status !== undefined) {
    if (body.status !== 'interested' && body.status !== 'approved' && body.status !== 'declined')
      fail('status must be interested, approved or declined')
    update.status = body.status
  }
  if (body.refundSent !== undefined) update.refundSent = bool(body, 'refundSent')
  if (body.dropOut !== undefined) {
    const d = body.dropOut as { refundCents?: unknown } | null
    if (
      typeof d !== 'object' ||
      d === null ||
      typeof d.refundCents !== 'number' ||
      !Number.isInteger(d.refundCents) ||
      d.refundCents < 0
    )
      fail('dropOut must give the refund as whole cents, 0 or more')
    update.dropOut = { refundCents: d.refundCents }
  }
  if (body.offerSpot !== undefined) update.offerSpot = bool(body, 'offerSpot')
  if (body.withdrawOffer !== undefined) update.withdrawOffer = bool(body, 'withdrawOffer')
  if (body.roomId !== undefined) {
    if (body.roomId !== null && typeof body.roomId !== 'string')
      fail('roomId must be a room or null')
    update.roomId = body.roomId || null
  }
  if (body.managedBy !== undefined) {
    if (body.managedBy !== null && (typeof body.managedBy !== 'string' || !body.managedBy))
      fail('managedBy must be a guest or null')
    update.managedBy = body.managedBy
  }
  if (body.email !== undefined) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      fail('Enter an email address')
    update.email = email
  }
  if (body.emailProblemSeen !== undefined) update.emailProblemSeen = bool(body, 'emailProblemSeen')
  return update
}

/** Up to $100,000 in whole cents, as trip prices go. */
const cents = (body: Body, key: string) => int(body, key, 1, 100_000_00)

/** A guest reporting a payment. The amount against what is due is checked where the guest's balance is known. */
export function parsePaymentReport(raw: unknown): PaymentReport {
  if (!raw || typeof raw !== 'object') fail('Expected a payment')
  const body = raw as Body
  if (body.certified !== true) fail('Tick "I sent this payment" to report it')
  return {
    guestPaymentAmount: cents(body, 'guestPaymentAmount'),
    // Null when the trip lists no ways to pay (its note says how).
    methodIndex: body.methodIndex === null ? null : int(body, 'methodIndex', 0, 7),
    sentOn: date(body, 'sentOn'),
    note: text(body, 'note', 500, false),
    certified: true,
    ...(body.forGuests === undefined ? {} : { forGuests: shares(body.forGuests) }),
  }
}

/** Who one payment covers and each one's share: one to twenty travelers, each with an amount. */
function shares(raw: unknown): { guestId: string; amount: number }[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20)
    fail('forGuests must list who the payment is for')
  return raw.map((x: unknown) => {
    if (!x || typeof x !== 'object') fail('forGuests must list who the payment is for')
    const share = x as Body
    if (typeof share.guestId !== 'string' || !share.guestId || share.guestId.length > 64)
      fail('forGuests must name each guest')
    return { guestId: share.guestId, amount: cents(share, 'amount') }
  })
}

export function parsePaymentDecision(raw: unknown): PaymentDecision {
  if (!raw || typeof raw !== 'object') fail('Expected a decision')
  const body = raw as Body
  if (body.status !== 'confirmed' && body.status !== 'not_received' && body.status !== 'reported')
    fail('status must be confirmed, not_received or reported')
  if (body.status === 'not_received')
    return body.note === undefined
      ? { status: 'not_received' }
      : { status: 'not_received', note: text(body, 'note', 200, false) }
  if (body.status !== 'confirmed') return { status: body.status }
  if (body.shares !== undefined) {
    if (!Array.isArray(body.shares) || body.shares.length === 0 || body.shares.length > 20)
      fail('shares must list what arrived for each payment')
    return {
      status: 'confirmed',
      shares: body.shares.map((x: unknown) => {
        if (!x || typeof x !== 'object') fail('Expected a share')
        const share = x as Body
        if (typeof share.paymentId !== 'string' || !share.paymentId) fail('paymentId is required')
        // Nothing arrived for one of them is less on another, or "not received" for the transfer.
        return {
          paymentId: share.paymentId,
          receivedPaymentAmount: cents(share, 'receivedPaymentAmount'),
        }
      }),
    }
  }
  if (body.receivedPaymentAmount === undefined) return { status: 'confirmed' }
  return {
    status: 'confirmed',
    // Nothing arrived is "not received", never a confirmation of $0.
    receivedPaymentAmount: cents(body, 'receivedPaymentAmount'),
  }
}

export function parsePaymentLog(raw: unknown): PaymentLog {
  if (!raw || typeof raw !== 'object') fail('Expected a payment')
  const body = raw as Body
  return {
    receivedPaymentAmount: cents(body, 'receivedPaymentAmount'),
    method: text(body, 'method', 160),
    sentOn: date(body, 'sentOn'),
    note: text(body, 'note', 500, false),
  }
}

/** Matching a forwarded receipt to a guest: who, how much and the day it was sent. */
export function parseMatchReceipt(raw: unknown): MatchReceiptInput {
  if (!raw || typeof raw !== 'object') fail('Expected a guest to match it to')
  const body = raw as Body
  return {
    guestId: text(body, 'guestId', 100),
    amountCents: cents(body, 'amountCents'),
    sentOn: date(body, 'sentOn'),
    confirm: body.confirm === true,
    remember: body.remember === true,
  }
}

/** Why a forwarded receipt is dismissed, from the fixed list. */
export function parseDismissReceipt(raw: unknown): DismissReceiptReason {
  const reason = (raw as Body | null)?.reason
  if (!DISMISS_RECEIPT_REASONS.includes(reason as DismissReceiptReason))
    fail('Say why it’s dismissed')
  return reason as DismissReceiptReason
}

/** A credit or charge on a guest's balance: which, how much, and why (required). */
export function parseAdjustment(raw: unknown): BalanceAdjustmentInput {
  if (!raw || typeof raw !== 'object') fail('Expected an adjustment')
  const body = raw as Body
  if (body.kind !== 'credit' && body.kind !== 'charge') fail('kind must be credit or charge')
  // One of the trip's add-ons (issue #14): the database takes its price and name from the trip.
  if (body.addOnId !== undefined) {
    if (body.kind !== 'charge' || typeof body.addOnId !== 'string' || !ADD_ON_ID.test(body.addOnId))
      fail('An add-on is a charge')
    return { kind: 'charge', amountCents: 1, reason: 'Add-on', addOnId: body.addOnId }
  }
  return {
    kind: body.kind,
    amountCents: cents(body, 'amountCents'),
    reason: text(body, 'reason', 200),
  }
}

/** A guest picking an add-on after signing: which traveler, which add-on. */
export function parseAddOnPick(raw: unknown): AddOnPick {
  if (!raw || typeof raw !== 'object') fail('Expected an add-on')
  const body = raw as Body
  const guestId = text(body, 'guestId', 64)
  const addOnId = body.addOnId
  if (typeof addOnId !== 'string' || !ADD_ON_ID.test(addOnId)) fail('Pick an add-on')
  return { guestId, addOnId }
}

/** A vendor expense: who, what for, how much, and when it was paid or is due (either may be left out). */
export function parseExpense(raw: unknown): ExpenseInput {
  if (!raw || typeof raw !== 'object') fail('Expected an expense')
  const body = raw as Body
  const optionalDate = (key: string) =>
    body[key] === null || body[key] === undefined || body[key] === '' ? null : date(body, key)
  return {
    payee: text(body, 'payee', 160),
    description: text(body, 'description', 300, false),
    amountCents: cents(body, 'amountCents'),
    paidOn: optionalDate('paidOn'),
    dueOn: optionalDate('dueOn'),
  }
}

export function parseSystemSettings(raw: unknown): SystemSettings {
  if (!raw || typeof raw !== 'object') fail('Expected settings')
  const limitedPreview = (raw as Body).limitedPreview
  if (typeof limitedPreview !== 'boolean') fail('limitedPreview must be true or false')
  return {
    waitlistBufferPercent: int(raw as Body, 'waitlistBufferPercent', 0, 100),
    limitedPreview,
    alertWindowHours: int(raw as Body, 'alertWindowHours', 1, 24),
  }
}

export function parseOrganizerRequest(raw: unknown): OrganizerRequestInput {
  if (!raw || typeof raw !== 'object') fail('Expected a request')
  const body = raw as Body
  // Asking to try a paid feature (issue #90): which one, and optionally why.
  if (body.kind === 'feature_access') {
    if (!PAID_FEATURES.some((f) => f.key === body.feature)) fail('feature must be a paid feature')
    const why = typeof body.text === 'string' ? body.text.trim() : ''
    if (why.length > 2000) fail('Keep it under 2000 characters.')
    return { kind: 'feature_access', feature: body.feature as PaidFeature, text: why }
  }
  if (body.kind !== 'refund_terms') fail('kind must be refund_terms or feature_access')
  return {
    kind: 'refund_terms',
    tripId: typeof body.tripId === 'string' && body.tripId ? body.tripId : undefined,
    text: text(body, 'text', 2000),
  }
}

export function parseTripRole(raw: unknown): TripRole {
  const role = (raw as Body | null)?.role
  if (role !== 'owner' && role !== 'organizer') fail('role must be owner or organizer')
  return role
}

export function parseTripPerson(raw: unknown): TripPersonInput {
  if (!raw || typeof raw !== 'object') fail('Expected a person')
  const email = text(raw as Body, 'email', 254).toLowerCase()
  if (!EMAIL.test(email)) fail('Enter an email address')
  return { email, role: parseTripRole(raw), notify: (raw as Body).notify !== false }
}
