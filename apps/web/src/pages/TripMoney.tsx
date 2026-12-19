// Trip Control's Trip Financials section (owner's decision, 2026-10-26): the trip's money at a glance, the totals and one line
// per guest, and the two spreadsheet exports. Everything comes from the trip already loaded: payments are a log
// (confirmed, waiting, not received, refunded), and each guest's price comes from the agreement they signed, with the
// organizer's credits and charges beside it (issue #17).
import {
  type Expense,
  type Guest,
  type OrganizerTrip,
  type Payment,
  type TripRoom,
  ownPartOf,
  totalDueCents,
} from '@cc/types'
import { DollarSign, Download, Scale } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAdminView } from '@/components/AdminView'
import { Dialog } from '@/components/Dialog'
import { CostSummary, summaryOf } from '@/components/TripPricing'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { money } from '@/lib/format'
import { amount, type Cell, downloadCsv, fileSlug, stamp } from '@/lib/csv'
import { signupOrder } from '@/lib/signups'
import { Expenses } from './TripExpenses'
import { IconCircle } from './TripGuests'

const sum = (payments: Payment[], status: Payment['status'], arrived = true) =>
  payments
    .filter((p) => p.status === status)
    .reduce((n, p) => n + ((arrived ? p.receivedPaymentAmount : p.guestPaymentAmount) ?? 0), 0)

/**
 * One guest's money: their signed price, their credits and charges, what they owe in all (`price` here, the two
 * together), what arrived, what's waiting for the organizer, what was refunded, and what's left.
 */
function moneyOf(g: Guest) {
  // A spot given as a gift (issue #124) is money its giver put in, as an organizer's own part is.
  const gift = g.terms?.giftCents ?? 0
  // An organizer going on their own trip: what they put in themselves is their price, already paid (issue #65).
  const own = (g.organizer ? (g.terms?.priceCents ?? 0) : 0) + gift
  // A drop-out's refund (owner's decision, 2026-12-06) is one amount sent back out of payments that stay confirmed.
  const dropOut = g.dropOutRefundCents ?? 0
  const paid = sum(g.payments, 'confirmed') + own - dropOut
  const waiting = sum(g.payments, 'reported', false)
  const refunded = sum(g.payments, 'refunded') + dropOut
  const signed = g.terms?.priceCents ?? 0
  const adjusted = g.terms?.adjustmentCents ?? 0
  const price = signed + adjusted
  return {
    signed,
    adjusted,
    price,
    gift,
    own,
    paid,
    waiting,
    refunded,
    left: g.terms ? Math.max(0, price - paid) : 0,
  }
}

/** What an organizer going on their own trip put in: what's arrived toward their share, which can be more than it. */
const putInOf = (terms: NonNullable<Guest['terms']>) => totalDueCents(terms) - terms.balanceCents

/** Pending guests' part of the Trip Financials bar: royal stripes, money that may still come. */
const PENDING_STRIPES =
  'repeating-linear-gradient(135deg, rgb(90 45 145 / 0.35) 0 3px, rgb(90 45 145 / 0.08) 3px 7px)'

const STATUS: Record<Guest['status'], string> = {
  approved: 'Accepted',
  interested: 'Waiting',
  declined: 'Turned down',
}
const statusOf = (g: Guest) =>
  g.droppedOutAt
    ? 'Dropped out'
    : g.status === 'interested' && g.waitlistedAt && !g.offeredAt
      ? 'Waitlist'
      : STATUS[g.status]

const outlined =
  'inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale'

/**
 * The trip's add-ons with who has each (issue #14): guests not turned down whose charge for it still counts, in sign-up
 * order. An add-on taken off the trip still shows while guests have it, by the name on their charge.
 */
export function addOnTakers(trip: OrganizerTrip) {
  const line = signupOrder(trip.guests).filter((g) => g.status !== 'declined')
  const has = (g: Guest, id: string) => g.adjustments.find((a) => a.addOnId === id && !a.removedAt)
  const ids = [
    ...trip.addOns.map((a) => a.id),
    ...line.flatMap((g) =>
      g.adjustments.flatMap((a) => (a.addOnId && !a.removedAt ? [a.addOnId] : []))
    ),
  ]
  return [...new Set(ids)].flatMap((id) => {
    const addOn = trip.addOns.find((a) => a.id === id)
    const takers = line.flatMap((g) => {
      const charge = has(g, id)
      return charge ? [{ g, cents: charge.amountCents, name: charge.reason }] : []
    })
    if (!addOn && takers.length === 0) return []
    return [
      {
        id,
        name: addOn?.name ?? takers[0].name,
        limit: addOn?.limit ?? null,
        takers,
        cents: takers.reduce((n, t) => n + t.cents, 0),
      },
    ]
  })
}

/** Guests and balances as spreadsheet rows: Trip Financials' export, and part of Download everything. */
export function guestRows(trip: OrganizerTrip): Cell[][] {
  const rows = signupOrder(trip.guests).map((g) => ({ g, m: moneyOf(g) }))
  // One column per add-on (issue #14): what the guest's charge for it is, blank when they don't have it.
  const addOns = addOnTakers(trip)
  const addOnCell = (g: Guest, id: string) => {
    const charge = g.adjustments.find((a) => a.addOnId === id && !a.removedAt)
    return charge ? amount(charge.amountCents) : null
  }
  return [
    [
      'Guest',
      'Trip Status',
      'Total Price',
      'Credits and Charges',
      'Gift',
      'Total Paid',
      'Total Pending Confirmation',
      'Total Refund',
      'Balance',
      'Joined',
      'Spot Paid',
      // Two add-ons may share a name: number the second so every column is told apart.
      ...addOns.map((a, i) => {
        const before = addOns.slice(0, i).filter((b) => b.name === a.name).length
        return `Add-on: ${a.name}${before ? ` (${before + 1})` : ''}`
      }),
    ],
    ...rows.map(({ g, m }) => [
      `${g.firstName} ${g.lastName}`.trim(),
      statusOf(g),
      g.terms ? amount(m.signed) : null,
      g.terms ? amount(m.adjusted) : null,
      g.terms ? amount(m.gift) : null,
      amount(m.paid),
      amount(m.waiting),
      amount(m.refunded),
      g.terms ? amount(m.left) : null,
      stamp(g.createdAt),
      stamp(g.spotPaidAt),
      ...addOns.map((a) => addOnCell(g, a.id)),
    ]),
  ]
}

/** Every payment as spreadsheet rows, as above. */
export function paymentRows(trip: OrganizerTrip): Cell[][] {
  const line = signupOrder(trip.guests)
  const STATUSES: Record<Payment['status'], string> = {
    reported: 'Pending confirmation',
    confirmed: 'Confirmed',
    not_received: 'Not received',
    refunded: 'Refunded',
  }
  return [
    [
      'Guest',
      'Payment Amount Sent',
      'Payment Amount Confirmed',
      'Payment Status',
      'Payment Method',
      'Payment Sent Date',
      'Note',
      'Payment Reported Date',
      'Payment Confirmed Date',
      'Entered By',
    ],
    ...line.flatMap((g) =>
      g.payments.map((p) => [
        `${g.firstName} ${g.lastName}`.trim(),
        amount(p.guestPaymentAmount),
        amount(p.receivedPaymentAmount),
        STATUSES[p.status],
        p.method,
        p.sentOn,
        p.note,
        stamp(p.reportedAt),
        stamp(p.decidedAt),
        p.loggedBy === 'organizer'
          ? 'Organizer'
          : p.loggedBy === 'email'
            ? 'Forwarded receipt'
            : 'Guest',
      ])
    ),
  ]
}

/** Vendor costs as spreadsheet rows, as above. */
export function expenseRows(expenses: Expense[]): Cell[][] {
  return [
    ['Paid To', 'For', 'Amount', 'Status', 'Paid Date', 'Due Date', 'Added'],
    ...expenses.map((e) => [
      e.payee,
      e.description,
      amount(e.amountCents),
      e.paidOn ? 'Paid' : 'Owed',
      e.paidOn,
      e.dueOn,
      stamp(e.createdAt),
    ]),
  ]
}

export function MoneyCard({
  trip,
  onExpensesChange,
}: {
  trip: OrganizerTrip
  /** After a cost is added, changed or removed here, so Trip Control's Actions follow. */
  onExpensesChange?: () => void
}) {
  const admin = useAdminView()
  const toast = useToast()
  // Vendor costs load on their own: they're the organizer's, never part of the trip guests and the public page see.
  const [expenses, setExpenses] = useState<Expense[] | null>(null)
  // An optional part (owner's decision, 2026-10-28): for trips that turned it on, or that have costs from the editor's
  // Pricing step (issue #65).
  const [loaded, setLoaded] = useState<Expense[] | null>(null)
  // Again when a payment due is marked paid from Actions (issue #116).
  const dueKey = trip.expensesDue.map((e) => e.id).join()
  useEffect(() => {
    api.getExpenses(trip.id, admin).then(setLoaded, () => setLoaded([]))
  }, [trip.id, admin, dueKey])
  useEffect(() => {
    // A trip that doesn't collect payments has only these costs in Trip Financials, so they always show (issue #153).
    const on = trip.options.vendorCosts || !trip.collectsPayments
    setExpenses(loaded && (on || loaded.length > 0) ? loaded : null)
  }, [loaded, trip.options.vendorCosts, trip.collectsPayments])
  // "Costs vs collecting" (owner's ask, 2026-11-01): the Pricing step's summary in a dialog; it needs the rooms.
  const [plan, setPlan] = useState<TripRoom[] | null>(null)
  const openPlan = () =>
    trip.options.costSplit === 'room'
      ? api.getRooms(trip.id, admin).then(setPlan, () => setPlan([]))
      : setPlan([])
  const line = signupOrder(trip.guests)
  const rows = line.map((g) => ({ g, m: moneyOf(g) }))
  const accepted = rows.filter((r) => r.g.status === 'approved')
  const totals = {
    // What the accepted crew still owe.
    owed: accepted.reduce((n, r) => n + r.m.left, 0),
    // Money that arrived (anyone's, waiting guests' too, never the organizer's own part), reported and not yet
    // confirmed, and sent back.
    collected: rows.reduce((n, r) => n + r.m.paid - r.m.own, 0),
    waiting: rows.reduce((n, r) => n + r.m.waiting, 0),
    refunded: rows.reduce((n, r) => n + r.m.refunded, 0),
  }
  const file = fileSlug(trip.name)

  function exportGuests() {
    downloadCsv(`${file}-guests-and-balances`, guestRows(trip))
    toast({ text: 'Downloaded Guests and balances.' })
  }

  function exportPayments() {
    downloadCsv(`${file}-payments`, paymentRows(trip))
    toast({ text: 'Downloaded Every payment.' })
  }

  function exportExpenses() {
    downloadCsv(`${file}-vendor-costs`, expenseRows(expenses ?? []))
    toast({ text: 'Downloaded Vendor costs.' })
  }

  // The picture of the trip's money (owner's ask, 2026-10-26: more visual, and no guest list, which Manage Guests
  // already shows): what the accepted crew agreed to pay, split into what arrived, what's waiting for the organizer
  // and what's still to come.
  // An organizer going on the trip isn't counted here (owner's ask, 2026-12-19): their share is covered by what they put
  // in, which isn't money collected from the crew. It's said in a line of its own instead.
  const crew = accepted.filter((r) => !r.g.organizer)
  // Pending guests (signed, not accepted yet, not on the waitlist) count too, as their own part of the bar (owner's ask,
  // 2026-12-19), so what's locked in stays apart from what may still come.
  const pending = rows.filter(
    (r) => r.g.status === 'interested' && r.g.terms && !r.g.waitlistedAt && !r.g.droppedOutAt
  )
  const counted = [...crew, ...pending]
  const crewAgreed = counted.reduce((n, r) => n + r.m.price, 0)
  const acceptedPaid = counted.reduce((n, r) => n + Math.min(r.m.paid, r.m.price), 0)
  const acceptedWaiting = counted.reduce(
    (n, r) => n + Math.min(r.m.waiting, Math.max(0, r.m.price - r.m.paid)),
    0
  )
  const left = (r: (typeof rows)[number]) =>
    Math.max(0, r.m.price - r.m.paid - Math.min(r.m.waiting, Math.max(0, r.m.price - r.m.paid)))
  const pendingLeft = pending.reduce((n, r) => n + left(r), 0)
  const toCome = crew.reduce((n, r) => n + left(r), 0)
  const pct = (cents: number) => (crewAgreed ? (cents / crewAgreed) * 100 : 0)
  const paidUp = crew.filter((r) => r.g.terms && r.m.left === 0).length
  // What the organizer put in themselves ("You put in"): money in, which pays vendors, though not from the crew.
  const putIn = ownPartOf(trip.options)
  const organizersGoing = accepted
    .filter((r) => r.g.organizer && r.g.terms && r.m.price > 0)
    .map(({ g, m }) => ({
      who: g.id === trip.myGuestId ? 'Your' : `${g.firstName}'s`,
      share: m.price,
      putIn: g.terms ? putInOf(g.terms) : 0,
      you: g.id === trip.myGuestId,
    }))
  // Where the money arrived, so it can be checked against Zelle, Cash App and the rest. A drop-out's refund comes off
  // the method of their payments, latest first, and shows as the marigold part of that bar (owner's ask, 2026-12-06).
  const byMethod = new Map<string, { kept: number; refunded: number }>()
  const methodOf = (name: string) =>
    byMethod.get(name) ?? byMethod.set(name, { kept: 0, refunded: 0 }).get(name)!
  for (const g of trip.guests) {
    let refund = g.dropOutRefundCents ?? 0
    const confirmed = g.payments.filter((p) => p.status === 'confirmed')
    for (const p of [...confirmed].reverse()) {
      const m = methodOf(p.method.split(' · ')[0])
      const cents = p.receivedPaymentAmount ?? 0
      const back = Math.min(refund, cents)
      refund -= back
      m.kept += cents - back
      m.refunded += back
    }
  }
  const methods = [...byMethod].sort((a, b) => b[1].kept - a[1].kept)
  const methodsTotal = methods.reduce((n, [, m]) => n + m.kept + m.refunded, 0)
  // Gifted spots, by who gave them (the gift's "Gift from Simone"), with gift links nobody has claimed yet.
  const gifts = new Map<string, { cents: number; who: string[] }>()
  const giftLine = (giver: string) =>
    gifts.get(giver) ?? gifts.set(giver, { cents: 0, who: [] }).get(giver)!
  for (const { g, m } of rows)
    if (m.gift > 0 && g.status !== 'declined') {
      const from = g.adjustments.find((a) => a.kind === 'gift' && !a.removedAt)?.reason ?? ''
      const line = giftLine(from.replace(/^Gift from /, '') || 'an organizer')
      line.cents += m.gift
      line.who.push(`${g.firstName} ${g.lastName}`.trim())
    }
  for (const x of trip.gifts)
    if (!x.claimedAt) giftLine(x.giverName).who.push(`${x.name} (not claimed yet)`)
  const gifted = [...gifts.values()].reduce((n, x) => n + x.cents, 0)
  const addOns = addOnTakers(trip)
  const legend = (label: string, cents: number, swatch: string, image?: string) => (
    <div className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`h-3 w-3 shrink-0 rounded-full ${swatch}`}
        style={image ? { backgroundImage: image } : undefined}
      />
      <span className="text-sm text-muted">{label}</span>
      <span className="ml-auto font-semibold sm:ml-0">{money(cents)}</span>
    </div>
  )
  const stat = (label: string, value: string) => (
    <div className="rounded-xl bg-ground px-4 py-3">
      <div className="text-sm text-muted">{label}</div>
      <div className="font-display text-xl font-extrabold">{value}</div>
    </div>
  )

  return (
    <section className="flex flex-col gap-5 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <h2 className="flex items-center gap-3 text-xl font-extrabold">
        <IconCircle icon={DollarSign} />
        Trip Financials
      </h2>
      {!trip.collectsPayments && (
        // No payments (issue #153): only the organizer's own costs and their due dates.
        <p className="-mt-2 text-body">
          This trip doesn’t collect payments, so this is just what you pay for it.
        </p>
      )}
      {trip.collectsPayments && plan && expenses && (
        <Dialog title="Costs vs collecting" onClose={() => setPlan(null)}>
          <p className="mb-4 text-sm text-muted">
            The plan from the editor’s Pricing step, with the trip full. What has come in so far is
            above.
          </p>
          <CostSummary
            expenses={expenses}
            {...summaryOf({
              options: trip.options,
              costCents: trip.costPerPersonCents,
              maxGuests: trip.maxGuests,
              going: trip.guests.some((g) => g.id === trip.myGuestId && g.status === 'approved'),
              rooms: plan,
              organizerRoomId: trip.guests.find(
                (g) => g.id === trip.myGuestId && g.organizer && g.status === 'approved'
              )?.roomId,
            })}
          />
        </Dialog>
      )}
      {trip.collectsPayments && (
        <>
          <div>
            <p className="text-body">
              <span className="font-display text-4xl font-extrabold text-ink">
                {money(acceptedPaid)}
              </span>{' '}
              of {money(crewAgreed)} collected
              {crewAgreed > 0 && (
                <span className="text-muted"> · {Math.round(pct(acceptedPaid))}%</span>
              )}
            </p>
            <div
              role="img"
              aria-label={`${money(acceptedPaid)} collected, ${money(acceptedWaiting)} waiting for you, ${money(toCome)} still to come, ${money(pendingLeft)} from pending guests, of ${money(crewAgreed)} in all`}
              className="mt-3 flex h-4 overflow-hidden rounded-full bg-royal-pale"
            >
              <span className="h-full bg-royal" style={{ width: `${pct(acceptedPaid)}%` }} />
              <span className="h-full bg-royal/40" style={{ width: `${pct(acceptedWaiting)}%` }} />
              <span
                className="ml-auto h-full"
                style={{ width: `${pct(pendingLeft)}%`, backgroundImage: PENDING_STRIPES }}
              />
            </div>
            <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:gap-6">
              {legend('Collected', acceptedPaid, 'bg-royal')}
              {legend('Waiting for you', acceptedWaiting, 'bg-royal/40')}
              {legend('Still to come', toCome, 'bg-royal-pale ring-1 ring-inset ring-royal/30')}
              {pending.length > 0 &&
                legend(
                  'Pending guests',
                  pendingLeft,
                  'ring-1 ring-inset ring-royal/30',
                  PENDING_STRIPES
                )}
            </div>
            <p className="mt-2 text-sm text-muted">
              Counts accepted guests, and pending guests who signed but aren't accepted yet: what
              they agreed to pay, with any credits and charges, and what came in toward it.
              {gifts.size > 0 && ' A gifted spot counts as paid by whoever gave it.'}
            </p>
            {organizersGoing.map((o) => (
              <p key={o.who} className="mt-1 text-sm text-muted">
                {o.who} {money(o.share)} share isn't counted here:{' '}
                {o.putIn >= o.share
                  ? `it's covered by the ${money(o.putIn)} ${o.you ? 'you' : 'they'} put in.`
                  : `${o.you ? "you've" : "they've"} put in ${money(o.putIn)} of it.`}
              </p>
            ))}
          </div>
          <div
            className={`grid grid-cols-2 gap-3 ${gifts.size > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'}`}
          >
            {stat('Paid in full', `${paidUp} of ${crew.length}`)}
            {stat('Waiting for you', money(totals.waiting))}
            {stat('All money in', money(totals.collected))}
            {gifts.size > 0 && stat('Gifted', money(gifted))}
            {stat('Refunded', money(totals.refunded))}
          </div>
          {gifts.size > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-muted">Gifted spots</h3>
              <ul className="flex flex-col divide-y divide-rule">
                {[...gifts].map(([giver, x]) => (
                  <li key={giver} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="font-semibold">Gifted by {giver}</div>
                      <div className="text-sm text-body">{x.who.join(' · ')}</div>
                    </div>
                    <div className="shrink-0 font-semibold">{money(x.cents)}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {addOns.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-muted">Add-ons</h3>
              <ul className="flex flex-col divide-y divide-rule">
                {addOns.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="font-semibold">
                        {a.name}{' '}
                        <span className="font-normal text-muted">
                          ·{' '}
                          {a.limit === null ? a.takers.length : `${a.takers.length} of ${a.limit}`}{' '}
                          {a.takers.length === 1 && a.limit === null ? 'guest' : 'guests'}
                        </span>
                      </div>
                      {a.takers.length > 0 && (
                        <div className="text-sm text-body">
                          {a.takers
                            .map((t) => `${t.g.firstName} ${t.g.lastName}`.trim())
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 font-semibold">{money(a.cents)}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {methods.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-muted">
                Confirmed, by how it was paid
              </h3>
              <ul className="flex flex-col gap-2">
                {methods.map(([name, m]) => (
                  <li key={name} className="flex items-center gap-3 text-sm">
                    <span className="w-28 shrink-0 truncate font-semibold">{name}</span>
                    <span className="flex h-2 flex-1 overflow-hidden rounded-full bg-royal-pale">
                      <span
                        className="block h-full bg-royal"
                        style={{ width: `${methodsTotal ? (m.kept / methodsTotal) * 100 : 0}%` }}
                      />
                      {m.refunded > 0 && (
                        <span
                          className="block h-full bg-marigold"
                          style={{ width: `${(m.refunded / methodsTotal) * 100}%` }}
                        />
                      )}
                    </span>
                    <span className="w-24 shrink-0 whitespace-nowrap text-right">
                      {money(m.kept)}
                      {m.refunded > 0 && (
                        <span className="block text-xs text-muted">
                          {money(m.refunded)} refunded
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {trip.collectsPayments && expenses && expenses.length > 0 && (
        <button type="button" onClick={openPlan} className={`${outlined} self-start`}>
          <Scale className="h-4 w-4" aria-hidden="true" />
          Costs vs collecting
        </button>
      )}
      {expenses && (
        <Expenses
          trip={trip}
          expenses={expenses}
          onChange={(next) => {
            setExpenses(next)
            onExpensesChange?.()
          }}
          collected={totals.collected + putIn}
          agreed={crew.reduce((n, r) => n + r.m.price, 0) + putIn}
          pendingAgreed={pending.reduce((n, r) => n + r.m.price, 0)}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {trip.collectsPayments && (
          <>
            <button type="button" onClick={exportGuests} className={outlined}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Guests and balances
            </button>
            <button type="button" onClick={exportPayments} className={outlined}>
              <Download className="h-4 w-4" aria-hidden="true" />
              Every payment
            </button>
          </>
        )}
        {expenses && expenses.length > 0 && (
          <button type="button" onClick={exportExpenses} className={outlined}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Vendor costs
          </button>
        )}
      </div>
      {(trip.collectsPayments || (expenses?.length ?? 0) > 0) && (
        <p className="-mt-2 text-sm text-muted">
          Spreadsheet files (CSV) for Excel, Numbers or Google Sheets. Names and money only, no
          contact details.
        </p>
      )}
    </section>
  )
}
