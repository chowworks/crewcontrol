import type { Trip } from '@prisma/client'
import { addOnsOf, itineraryOf, optionsOf } from './trip-mapper'
import { fail, text, type Body } from './trip-input'
import type {
  PaymentMethod,
  RoomPlanLayout,
  TripHighlight,
  TripInput,
  TripKeyDate,
  TripPhoto,
  TripSection,
} from './trip-types'

/**
 * Copy a trip as a new draft (issue #177; owner's decisions, 2026-12-19): the trip's setup, never its people or money.
 * Copied: photos, highlights, sections, the itinerary, rooms and their prices, the price and payment plan, ways to pay, join mode,
 * refund terms, options, add-ons (a paid feature), the floor plan's rooms (no one in them) and the answered questions everyone sees. Not copied:
 * guests, payments, signatures, the Interested list, announcements, unanswered or private questions, the trip log,
 * other owners and organizers, gifts and vendor costs. Every date moves by the gap between the old and new start.
 */
export interface TripCopyInput {
  name: string
  startDate: string
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function parseTripCopy(raw: unknown): TripCopyInput {
  if (!raw || typeof raw !== 'object') fail('Expected a name and a start date')
  const body = raw as Body
  const startDate = text(body, 'startDate', 10)
  if (!DATE.test(startDate) || Number.isNaN(Date.parse(startDate)))
    fail('startDate must be a date (YYYY-MM-DD)')
  return { name: text(body, 'name', 80), startDate }
}

const DAY = 86_400_000

/** Whole days from `from` to `to`, both 'YYYY-MM-DD'. */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)

/** A calendar date moved by whole days. */
export const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)

/** The new draft's trip, as the editor would save it: unpublished, with every date moved to the new start. */
export function copiedTrip(row: Trip, input: TripCopyInput): TripInput {
  const days = daysBetween(row.startDate, input.startDate)
  const keyDates = (row.keyDates as unknown as TripKeyDate[]).map((k) => {
    // "Mark done" was about the old trip's date.
    const copy: TripKeyDate = { ...k, date: shiftDate(k.date, days) }
    delete copy.doneOn
    return copy
  })
  return {
    name: input.name,
    destination: row.destination,
    startDate: input.startDate,
    endDate: shiftDate(row.endDate, days),
    organizerName: row.organizerName,
    description: row.description,
    costPerPersonCents: row.costPerPersonCents,
    installmentCount: row.installmentCount,
    paymentDueDates: (row.paymentDueDates as unknown as string[]).map((d) => shiftDate(d, days)),
    paymentReminderDays: row.paymentReminderDays,
    firstPaymentCents: row.firstPaymentCents,
    paymentShares: (row.paymentShares as unknown as number[] | null) ?? null,
    galleryTitle: row.galleryTitle,
    showGuestNames: row.showGuestNames,
    paymentMethods: row.paymentMethods as unknown as PaymentMethod[],
    paymentInstructions: row.paymentInstructions,
    published: false,
    photos: row.photos as unknown as TripPhoto[],
    highlights: row.highlights as unknown as TripHighlight[],
    keyDates,
    sections: row.sections as unknown as TripSection[],
    // Its days count from the trip's first day, so they move with the start on their own.
    itinerary: itineraryOf(row),
    // Add-ons (issue #14), their last days moved with the trip; the service drops them if the copier lacks the feature.
    addOns: addOnsOf(row).map((a) => ({
      ...a,
      lastDay: a.lastDay === null ? null : shiftDate(a.lastDay, days),
    })),
    maxGuests: row.maxGuests,
    joinMode: row.joinMode as TripInput['joinMode'],
    refundPolicy: row.refundPolicy as TripInput['refundPolicy'],
    collectsPayments: row.collectsPayments,
    options: optionsOf(row),
    saveTheDate: row.saveTheDate,
    timeZone: row.timeZone,
    // Joining closes as long before the new start as before the old one (issue #182).
    joinClosesAt: row.joinClosesAt
      ? `${shiftDate(row.joinClosesAt.slice(0, 10), days)}${row.joinClosesAt.slice(10)}`
      : null,
    joinClosesZone: row.joinClosesZone,
  }
}

/**
 * The floor plan's parts and rooms on the copy, each room tile pointing at the copy's room; nobody placed in it and no
 * names waiting, since the people stay with the old trip.
 */
export function copiedPlanLayout(
  layout: RoomPlanLayout,
  roomIds: Map<string, string>
): RoomPlanLayout {
  return {
    sections: layout.sections ?? [],
    tiles: (layout.tiles ?? [])
      .filter((t) => t.roomId === null || roomIds.has(t.roomId))
      .map((t) => ({ ...t, roomId: t.roomId === null ? null : roomIds.get(t.roomId)! })),
    spots: [],
    waiting: [],
  }
}
