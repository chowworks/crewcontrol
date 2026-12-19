import { PAYMENT_METHOD_KINDS, type TripInput } from '@cc/types'
import { JOIN_MODES, JOIN_MODES_NO_PAYMENTS, REFUND_POLICIES } from './tripChoices'

/**
 * The publish checklist (issue #181): what a trip still lacks that guests would notice, and the choices worth a
 * second look before guests see the trip. Nothing here stops Publish; it only says what's missing.
 */
export interface ReadinessItem {
  key: string
  /** What it is, in the organizer's words: "Cover photo". */
  label: string
  /** Done: what's there ("Jun 10 to 13"). Missing: how to fix it ("Add a photo on Sign-ups and the trip page"). */
  line: string
  /** Missing: a short to-do for the step it's on, in the editor's steps menu ("Add a cover photo"). */
  todo: string
  /** The editor step (1 to 6) that fixes or changes it. */
  step: number
  done: boolean
}

export interface Readiness {
  /** Missing until done: a cover photo, dates, and on a trip that collects payments, the price, plan and ways to pay. */
  needed: ReadinessItem[]
  /** Choices that are never missing but worth a look: who gets a spot, refunds, the spots limit, reminders. */
  check: ReadinessItem[]
  doneCount: number
  /** The items still missing, in order. */
  missing: ReadinessItem[]
}

type Trip = Pick<
  TripInput,
  | 'photos'
  | 'startDate'
  | 'endDate'
  | 'collectsPayments'
  | 'costPerPersonCents'
  | 'installmentCount'
  | 'paymentDueDates'
  | 'paymentMethods'
  | 'maxGuests'
  | 'joinMode'
  | 'refundPolicy'
  | 'paymentReminderDays'
>

const day = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export function readinessOf(trip: Trip): Readiness {
  const pays = trip.collectsPayments
  const dueSet = trip.paymentDueDates.filter(Boolean).length
  const needed: ReadinessItem[] = [
    {
      key: 'cover',
      todo: 'Add a cover photo',
      label: 'Cover photo',
      step: 2,
      done: trip.photos.length > 0,
      line:
        trip.photos.length > 0
          ? 'The first photo is the cover.'
          : 'Add a photo. The first one is the cover.',
    },
    {
      key: 'dates',
      todo: 'Add the trip dates',
      label: 'Trip dates',
      step: 1,
      done: Boolean(trip.startDate && trip.endDate),
      line:
        trip.startDate && trip.endDate
          ? `${day(trip.startDate)} to ${day(trip.endDate)}`
          : 'Add when the trip starts and ends.',
    },
  ]
  if (pays)
    needed.push(
      {
        key: 'price',
        todo: 'Set the price',
        label: 'Price',
        step: 4,
        done: trip.costPerPersonCents > 0,
        line:
          trip.costPerPersonCents > 0
            ? `$${(trip.costPerPersonCents / 100).toLocaleString('en-US')} per person`
            : 'Say what the trip costs per person.',
      },
      {
        key: 'plan',
        todo: 'Set due dates',
        label: 'Payment plan',
        step: 5,
        done: dueSet >= trip.installmentCount,
        line:
          dueSet >= trip.installmentCount
            ? trip.installmentCount === 1
              ? 'One payment, with its due date'
              : `${trip.installmentCount} payments, each with a due date`
            : 'Set when each payment is due.',
      },
      {
        key: 'ways',
        todo: 'Add ways to pay',
        label: 'Ways to pay',
        step: 5,
        done: trip.paymentMethods.length > 0,
        line:
          trip.paymentMethods.length > 0
            ? [
                ...new Set(
                  trip.paymentMethods.map((m) =>
                    m.kind === 'custom'
                      ? m.label
                      : (PAYMENT_METHOD_KINDS.find((k) => k.kind === m.kind)?.name ?? m.kind)
                  )
                ),
              ].join(', ')
            : 'Add how guests pay you, like Zelle or Cash App.',
      }
    )
  const modes = pays ? JOIN_MODES : JOIN_MODES_NO_PAYMENTS
  const check: ReadinessItem[] = [
    {
      key: 'joinMode',
      todo: '',
      label: 'Who gets a spot',
      step: 2,
      done: true,
      line: modes.find((m) => m.value === trip.joinMode)?.label ?? '',
    },
    {
      key: 'spots',
      todo: '',
      label: 'Spots',
      step: 2,
      done: trip.maxGuests !== null,
      line:
        trip.maxGuests !== null
          ? `${trip.maxGuests} spots`
          : 'No limit. Anyone who signs can get a spot.',
    },
  ]
  if (pays)
    check.push(
      {
        key: 'refunds',
        todo: '',
        label: 'Refunds',
        step: 2,
        done: true,
        line: REFUND_POLICIES.find((r) => r.value === trip.refundPolicy)?.label ?? '',
      },
      {
        key: 'reminders',
        todo: '',
        label: 'Payment reminders',
        step: 5,
        done: trip.paymentReminderDays !== null,
        line:
          trip.paymentReminderDays !== null
            ? `On, ${trip.paymentReminderDays} days before each due date`
            : 'Off. Guests get no email before a payment is due.',
      }
    )
  const missing = needed.filter((i) => !i.done)
  return { needed, check, doneCount: needed.length - missing.length, missing }
}

// Which editor steps the organizer has finished (moved on from) at least once, per trip, on this device. Steps they
// haven't reached yet don't nag about what's missing (owner's decision, 2026-12-18).
const finishedKey = (tripId: string) => `travelhq:finished-steps:${tripId}`

export function finishedSteps(tripId: string): number[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(finishedKey(tripId)) ?? '[]')
    return Array.isArray(v) ? v.filter((n): n is number => typeof n === 'number') : []
  } catch {
    return []
  }
}

/** Records a step as finished and returns the steps finished so far. */
export function finishStep(tripId: string, step: number): number[] {
  const steps = finishedSteps(tripId)
  if (steps.includes(step)) return steps
  const next = [...steps, step]
  try {
    localStorage.setItem(finishedKey(tripId), JSON.stringify(next))
  } catch {
    // Private browsing without storage: the steps just don't remember.
  }
  return next
}
