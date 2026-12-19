import { money } from '../join/agreement'
import { canPay, owed } from '../join/guest-pay'
import {
  nextPaymentNumber,
  payeeFor,
  paymentMethodName,
  splitsWaysToPay,
  usedForPayment,
  datedSchedule,
  receiptToForward,
  giftCovers,
  totalDueCents,
  type JoinView,
  type MyGuest,
  type PaymentMethod,
  type PlannedPayment,
} from '../trips/trip-types'
import type { GuestEmailContext } from './email-template'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2027-06-12' → "Jun 12, 2027"; anything else as it is. */
export function day(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : iso
}

/** "Jun 12 – 19, 2027", "Jun 28 – Jul 3, 2027", "Dec 30, 2027 – Jan 2, 2028". */
export function dateRange(start: string, end: string): string {
  const [a, b] = [day(start), day(end)]
  if (start.slice(0, 4) !== end.slice(0, 4)) return `${a} – ${b}`
  const year = start.slice(0, 4)
  const from = a.replace(`, ${year}`, '')
  const to =
    start.slice(0, 7) === end.slice(0, 7)
      ? String(Number(end.slice(8)))
      : b.replace(`, ${year}`, '')
  return `${from} – ${to}, ${year}`
}

const STATUS = { interested: 'Signed', approved: 'Accepted', declined: 'Turned down' } as const

/**
 * What an email to a guest who joined can use, from their join page's view (`JoinService.view`) and what only the
 * server knows: their contact details and how the trip takes payment. Payment details are always here (owner's
 * decision, 2026-10-28); whether an email shows them is up to its wording, which checks guest.canPay, the same rule
 * as their join page.
 */
export interface GuestFacts {
  email: string
  phone: string
  paymentMethods: PaymentMethod[]
  paymentInstructions: string
  /** The trip's whole receipts address, when forwarded receipts are on and the trip has one (forwardTo). */
  receiptsEmail?: string | null
  /** The organizer's email: a guest's reply goes to them, not to Travel HQ (owner's decision, 2026-10-28). */
  replyTo?: string
  /** The name typed by whoever signed this traveler up, when it wasn't the traveler (issue #46). */
  signedBy?: string
  /** Who gave them their spot as a gift (issue #124), by first name. */
  giftFrom?: string
}

/**
 * What an email to a guest uses of their join page's view: the trip and their own place on it. An organizer's step
 * (accepting a guest) builds the same from Trip Control's data.
 */
export interface GuestEmailView {
  trip: Pick<
    JoinView['trip'],
    | 'slug'
    | 'name'
    | 'destination'
    | 'startDate'
    | 'endDate'
    | 'organizerName'
    | 'description'
    | 'costPerPersonCents'
    | 'installmentCount'
    | 'highlights'
    | 'keyDates'
    | 'joinMode'
    | 'refundPolicy'
    | 'collectsPayments'
  > & { rooms: { id: string; name: string }[] } & (
      | { paymentPlan: PlannedPayment[] } // the join page's view
      | { paymentDueDates: string[] } // Trip Control's
    )
  me: Pick<
    MyGuest,
    'firstName' | 'lastName' | 'status' | 'roomId' | 'waitlistedAt' | 'offeredAt' | 'terms'
  > | null
}

export function guestEmailContext(
  view: GuestEmailView,
  facts: GuestFacts,
  webUrl: string
): GuestEmailContext {
  const { trip, me } = view
  if (!me) throw new Error('An email to a guest needs a guest who joined')
  const terms = me.terms
  const left = terms ? owed(terms) : null
  // Their signed plan, with the trip's due dates when they signed before it had any (as reminders do).
  const tripDue =
    'paymentPlan' in trip ? trip.paymentPlan.map((p) => p.dueOn) : trip.paymentDueDates
  const plan = terms ? datedSchedule(terms, tripDue) : []
  const hasDeposit = plan.length > 1 && plan[0].amountCents !== plan[1].amountCents
  const nextPayment = terms ? nextPaymentNumber(terms) : 1
  const ways = facts.paymentMethods.filter((m) => usedForPayment(m, nextPayment))
  return {
    trip: {
      name: trip.name,
      destination: trip.destination,
      startDate: day(trip.startDate),
      endDate: day(trip.endDate),
      dates: dateRange(trip.startDate, trip.endDate),
      organizerName: trip.organizerName,
      description: trip.description,
      pricePerPerson: money(trip.costPerPersonCents),
      installmentCount: trip.installmentCount,
      paysFirst: trip.joinMode !== 'accept_first' && trip.collectsPayments,
      collectsPayments: trip.collectsPayments,
      pageLink: `${webUrl}/t/${trip.slug}`,
      joinLink: `${webUrl}/t/${trip.slug}/join`,
      highlights: trip.highlights.map((h) => ({ title: h.title, detail: h.detail })),
      // Dates only organizers see (issue #117) never reach a guest's email.
      keyDates: trip.keyDates
        .filter((k) => !k.organizersOnly)
        .map((k) => ({ date: day(k.date), label: k.label })),
    },
    guest: {
      firstName: me.firstName,
      lastName: me.lastName,
      fullName: `${me.firstName} ${me.lastName}`.trim(),
      email: facts.email,
      phone: facts.phone,
      status: STATUS[me.status],
      accepted: me.status === 'approved',
      // A gifted guest with only add-ons left gets no payment details (issue #14).
      canPay:
        trip.collectsPayments && canPay(trip.joinMode, me) && !(me.terms && giftCovers(me.terms)),
      waitlisted: Boolean(me.waitlistedAt) && !me.offeredAt && me.status !== 'approved',
      room: trip.rooms.find((r) => r.id === me.roomId)?.name ?? '',
      signedBy: facts.signedBy?.trim() ?? '',
      signedByFirstName: facts.signedBy?.trim().split(/\s+/)[0] ?? '',
      giftFrom: facts.giftFrom?.trim() ?? '',
    },
    paymentDetails:
      terms && left
        ? {
            // Only the ways for the payment they pay next (issue #154): payment 3 may go to the resort, not Kendra.
            // A way someone else gets names them: "Card by phone to Aruba Resort".
            methods: ways.map((m) => ({
              name:
                m.payee &&
                !paymentMethodName(m).toLowerCase().includes(m.payee.trim().toLowerCase())
                  ? `${paymentMethodName(m)} to ${m.payee}`
                  : paymentMethodName(m),
              handle: m.handle.trim(),
              note: m.note?.trim() ?? '',
            })),
            oneMethod: ways.length === 1,
            // The payment they pay next goes to the organizer the same ways as every other, so "Send Kendra $400";
            // otherwise just "Send $600", with the ways below saying where.
            // With someone else in the plan, "send Kendra" only when nothing from here on goes to them: a reminder's
            // amount can cover a later payment that goes to the resort.
            toOrganizer: facts.paymentMethods.some((m) => m.payee)
              ? plan.every(
                  (_, i) => i + 1 < nextPayment || payeeFor(facts.paymentMethods, i + 1) === null
                )
              : !splitsWaysToPay(facts.paymentMethods),
            nextPayment,
            instructions: facts.paymentInstructions,
            receiptsEmail: facts.receiptsEmail ?? '',
            receiptToForward: receiptToForward(ways),
            price: money(terms.priceCents),
            // The organizer's credits and charges (issue #17), signed, and the price with them.
            adjustments:
              terms.adjustmentCents === 0
                ? ''
                : `${terms.adjustmentCents < 0 ? '−' : '+'}${money(Math.abs(terms.adjustmentCents))}`,
            gift: terms.giftCents > 0 ? money(terms.giftCents) : '',
            total: money(totalDueCents(terms)),
            firstPayment: money(terms.firstInstallmentCents),
            firstDue: plan[0]?.dueOn ? day(plan[0].dueOn) : '',
            plan: plan.map((p, i) => ({
              date: p.dueOn ? day(p.dueOn) : '',
              amount: money(p.amountCents),
              // Where each payment goes, once the trip sends them different ways: "Cash App", "Aruba Resort".
              way: splitsWaysToPay(facts.paymentMethods)
                ? facts.paymentMethods
                    .filter((m) => usedForPayment(m, i + 1))
                    .map(paymentMethodName)
                    .join(' or ')
                : '',
              // Who gets it, once some payments go to someone else: "Aruba Resort", or the organizer.
              paidTo: facts.paymentMethods.some((m) => m.payee)
                ? (payeeFor(facts.paymentMethods, i + 1) ?? trip.organizerName)
                : '',
            })),
            onePayment: plan.length <= 1,
            datesSet: plan.length > 0 && plan.every((p) => p.dueOn),
            // A deposit: the signed plan's first payment differs from the rest ("Deposit first").
            deposit: hasDeposit,
            depositKept: hasDeposit && trip.refundPolicy === 'first_payment_kept',
            paid: money(terms.paidCents),
            pending: money(terms.pendingCents),
            left: money(left.left),
            dueNow: money(left.dueNow),
            installmentCount: terms.installmentCount,
          }
        : undefined,
  }
}
