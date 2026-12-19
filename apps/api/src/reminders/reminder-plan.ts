import {
  JOIN_CLOSE_REMINDER_DAYS,
  closingZone,
  tripNow,
  type ClosingTrip,
  dueDatesOf,
  getsPaymentNudges,
  owedBy,
  VENDOR_REMINDER_DAYS,
  type Guest,
  type OrganizerTrip,
  type TripKeyDate,
} from '../trips/trip-types'

/**
 * Which reminders a trip sends, when, and to whom (issue #12). Payment reminders before each installment's due date and
 * on the day (issue #170), to the guests who still owe something by then, from the plan each guest signed; late nudges
 * a day and a week after it, when the trip has them on; and a key date reminder, to every accepted guest. Each goes out
 * once to each guest, in the morning of its day; one missed (the API was down) still goes later, until its last day.
 * Pure, so its spec can pin it down.
 */

export interface PlannedReminder {
  /** What the sent log records it by: a guest gets each key once. */
  key: string
  /** A late nudge is a payment reminder sent after the due date (issue #170). */
  kind: 'payment' | 'late' | 'date'
  /** The date it's about, and the day it goes out ('YYYY-MM-DD'). */
  date: string
  sendOn: string
  /** The last day it may still go out, when not the date itself (a late nudge goes after it). */
  until?: string
  /** "Payment 2 of 3", or the key date's words. */
  label: string
}

/** A reminder and who it's for, whether or not it's time yet. */
export interface ReminderFor {
  reminder: PlannedReminder
  guest: Guest
  /** For a payment reminder: what the guest owes by its date, after what they paid or reported. */
  owedCents: number
}

/** The hour (UTC) a reminder goes out on its day: 14:00 UTC is the morning across the US. */
export const SEND_HOUR_UTC = 14

export const isoDay = (d: Date) => d.toISOString().slice(0, 10)

export function minusDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - days)
  return isoDay(d)
}

export function plusDays(date: string, days: number): string {
  return minusDays(date, -days)
}

/** The days after a missed due date that a late nudge goes out (issue #170): a day later, and a week later. */
export const LATE_NUDGE_DAYS = [1, 7] as const

/**
 * A late-payment email, from the schedule (late1, late7) or the Nudge button: a guest gets at most one of these every
 * 24 hours, whoever sends it (owner's decision, 2026-12-19).
 */
export const isLateKey = (key: string) => key.startsWith('nudge:') || /:late\d+$/.test(key)
export const LATE_EMAIL_GAP_MS = 24 * 60 * 60 * 1000

/** When each guest last got a late-payment email, from the sent log. */
export function lastLateEmails(
  sends: { guestId: string; key: string; sentAt: Date }[]
): Map<string, Date> {
  const out = new Map<string, Date>()
  for (const s of sends) {
    if (!isLateKey(s.key)) continue
    const had = out.get(s.guestId)
    if (!had || s.sentAt > had) out.set(s.guestId, s.sentAt)
  }
  return out
}

/** Whether a guest last emailed about being late at `last` may get another at `now`. */
export const mayEmailLate = (last: Date | undefined, now: Date) =>
  !last || now.getTime() - last.getTime() >= LATE_EMAIL_GAP_MS

/**
 * The days after someone started joining that a join nudge goes out (issue #176): 2 days later, and a week later. Each
 * may still go until the day before the next one's (the last, a week after it), so a run missed while the API was down
 * still sends it, but never both.
 */
export const JOIN_NUDGE_DAYS = [2, 7] as const

/**
 * Whether "Joining closes soon" is due (issue #182): the trip has a closing time, it hasn't come yet on the trip's
 * clock, and it's JOIN_CLOSE_REMINDER_DAYS days away or less. A closing time set closer than that is due at once.
 */
export function joinClosingDue(trip: ClosingTrip, now: Date): boolean {
  if (!trip.joinClosesAt) return false
  const at = new Date(`${trip.joinClosesAt}:00Z`)
  const from = new Date(at.getTime() - JOIN_CLOSE_REMINDER_DAYS * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16)
  const local = tripNow(closingZone(trip), now)
  return local >= from && local < trip.joinClosesAt
}

/**
 * Which join nudge is due at `now` (1 or 2) for someone who started joining at `startedAt` and has had `sent` of them,
 * or null. Past the second one's window, none: a trip that turns nudges on doesn't email people who came by months ago.
 */
export function joinNudgeDue(startedAt: Date, sent: number, now: Date): 1 | 2 | null {
  const start = isoDay(startedAt)
  for (let i = JOIN_NUDGE_DAYS.length - 1; i >= 0; i--) {
    const days = JOIN_NUDGE_DAYS[i]
    const next = JOIN_NUDGE_DAYS[i + 1] ?? days + 7
    const r: PlannedReminder = {
      key: `join:${i + 1}`,
      kind: 'date',
      date: start,
      sendOn: plusDays(start, days),
      until: plusDays(start, next - 1),
      label: '',
    }
    if (isDue(r, now)) return sent > i ? null : ((i + 1) as 1 | 2)
  }
  return null
}

/** The last day a reminder may still go out. */
export const lastDay = (r: PlannedReminder) => r.until ?? r.date

/** Whether a reminder goes out at `now`: its morning has come, and its last day hasn't passed. */
export function isDue(r: PlannedReminder, now: Date): boolean {
  const today = isoDay(now)
  const started = today > r.sendOn || (today === r.sendOn && now.getUTCHours() >= SEND_HOUR_UTC)
  return started && today <= lastDay(r)
}

/**
 * Every reminder the trip's settings ask for, for each guest it's for, past or not, in the order they go out. Guests
 * who stopped updates for this trip, and anyone turned down, get none.
 */
export function remindersFor(
  trip: Pick<
    OrganizerTrip,
    'keyDates' | 'paymentDueDates' | 'paymentReminderDays' | 'joinMode' | 'options'
  >,
  guests: Guest[],
  stopped: (g: Guest) => boolean
): ReminderFor[] {
  const out: ReminderFor[] = []
  for (const guest of guests) {
    if (stopped(guest) || guest.status === 'declined') continue
    // An organizer going on their own trip gets no payment reminders: the money is theirs to track (issue #53). Removed
    // as an organizer and not signed yet: no signature, no nudges (owner's decision, 2026-12-10).
    const reminding = trip.paymentReminderDays !== null
    const nudging = trip.options.lateNudges
    if ((reminding || nudging) && getsPaymentNudges(trip.joinMode, guest)) {
      const dates = dueDatesOf(guest, trip)
      dates.forEach((date, i) => {
        const owedCents = owedBy(guest.terms!, i + 1)
        if (owedCents === 0) return
        const label = `Payment ${i + 1} of ${dates.length}`
        const add = (reminder: Omit<PlannedReminder, 'date' | 'label'>) =>
          out.push({ reminder: { date, label, ...reminder }, guest, owedCents })
        if (reminding) {
          const days = trip.paymentReminderDays as number
          add({ key: `payment:${i + 1}:${date}`, kind: 'payment', sendOn: minusDays(date, days) })
          // And the morning it's due (issue #170), unless that was the one above.
          if (days > 0) add({ key: `payment:${i + 1}:${date}:due`, kind: 'payment', sendOn: date })
        }
        if (nudging)
          LATE_NUDGE_DAYS.forEach((late, j) =>
            add({
              key: `payment:${i + 1}:${date}:late${late}`,
              kind: 'late',
              sendOn: plusDays(date, late),
              // Until the next nudge's day, so a run missed while the API was down still sends it, but never both.
              until: plusDays(date, (LATE_NUDGE_DAYS[j + 1] ?? late + 7) - 1),
            })
          )
      })
    }
    if (guest.status === 'approved')
      for (const k of trip.keyDates)
        // A date only organizers see reminds them instead (organizerDateReminders).
        if (!k.organizersOnly && k.remindDaysBefore !== undefined && k.remindDaysBefore !== null)
          out.push({
            reminder: {
              key: `date:${k.date}:${k.label}`,
              kind: 'date',
              date: k.date,
              sendOn: minusDays(k.date, k.remindDaysBefore),
              label: k.label,
            },
            guest,
            owedCents: 0,
          })
  }
  return out.sort(
    (a, b) =>
      a.reminder.sendOn.localeCompare(b.reminder.sendOn) ||
      a.reminder.date.localeCompare(b.reminder.date)
  )
}

/**
 * The reminders for a trip's dates only organizers see (issue #117), one per date, for its owners and organizers. The
 * same timing as a guest's key date reminder; each goes once (OrganizerReminderSend).
 */
export function organizerDateReminders(keyDates: TripKeyDate[]): PlannedReminder[] {
  return keyDates
    .filter(
      (k) =>
        k.organizersOnly &&
        !k.doneOn &&
        k.remindDaysBefore !== undefined &&
        k.remindDaysBefore !== null
    )
    .map((k) => ({
      key: `date:${k.date}:${k.label}`,
      kind: 'date' as const,
      date: k.date,
      sendOn: minusDays(k.date, k.remindDaysBefore as number),
      label: k.label,
    }))
}

/** "today", "tomorrow", "in 3 days", "in 1 week", "in 2 weeks", "in 30 days": how soon, from `today`. */
export function howSoon(date: string, today: string): string {
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000
  )
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days === 7) return 'in 1 week'
  if (days === 14) return 'in 2 weeks'
  return `in ${days} days`
}

/**
 * Which reminder a vendor payment's organizers get at `now` (issue #116), if any: 'early' from the morning
 * VENDOR_REMINDER_DAYS before its due date, 'due' the morning it's due. Only while it's still owed; each once per due
 * date (`remindedEarlyFor`, `remindedDueFor`). One added inside the week gets its early one at once; one added on
 * the day gets only the day's. Nothing once the date has passed: Trip Control's Actions show it as overdue.
 */
export function vendorReminder(
  e: {
    paidOn: string | null
    dueOn: string | null
    remindedEarlyFor: string | null
    remindedDueFor: string | null
  },
  now: Date
): 'early' | 'due' | null {
  if (e.paidOn || !e.dueOn) return null
  const due: PlannedReminder = {
    key: 'due',
    kind: 'date',
    date: e.dueOn,
    sendOn: e.dueOn,
    label: '',
  }
  if (isDue(due, now)) return e.remindedDueFor === e.dueOn ? null : 'due'
  if (isoDay(now) >= e.dueOn) return null
  const early = { ...due, sendOn: minusDays(e.dueOn, VENDOR_REMINDER_DAYS) }
  return isDue(early, now) && e.remindedEarlyFor !== e.dueOn ? 'early' : null
}

/** "1 day", "7 days": how long ago a due date was, from `today` (issue #170). */
export function howLate(date: string, today: string): string {
  const days = Math.max(
    1,
    Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000)
  )
  return days === 1 ? '1 day' : `${days} days`
}
