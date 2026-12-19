import type {
  BalanceAdjustmentInput,
  DismissReceiptReason,
  ForwardedReceiptItem,
  GiftInput,
  Guest,
  GuestUpdate,
  MatchReceiptInput,
  OrganizerTrip,
  Payment,
  PaymentDecision,
  PaymentLog,
  PaymentMethod,
  RefundPolicy,
  SignedAgreement,
  TripGift,
  TripRoom,
} from '@cc/types'
import {
  giftsWaiting,
  paymentMethodLabel,
  paymentMethodName,
  splitsWaysToPay,
  usedForPayment,
} from '@cc/types'
import { ArrowLeft, Pencil, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AccountMenu } from '@/components/AccountMenu'
import { AdminViewNote, useAdminFallback, useAdminView } from '@/components/AdminView'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/Dialog'
import { FlyerDialog } from '@/components/FlyerDialog'
import { InstagramDialog } from '@/components/InstagramDialog'
import { HelpButton } from '@/components/HelpButton'
import { Logo } from '@/components/Logo'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { money, shortDate } from '@/lib/format'
import { centsFrom, confirmedLookalike, dollarsFor } from '@/lib/payments'
import { Money } from '@/components/EditorParts'
import { DangerZone } from './DeleteTrip'
import { PeopleStrip } from './PeopleStrip'
import { ActionsCard, GuestsCard, transferOf } from './TripGuests'
import { ReadinessActionRow } from './Readiness'
import { readinessOf } from '../lib/readiness'
import type { OrganizerGoingInput } from './OrganizerGoing'
import { useTripInterest } from './TripInterest'
import { TripLinkCard } from './TripLink'
import { TripLogCard } from './TripLog'
import { AnnouncementsCard } from './TripAnnouncements'
import { useTripChangeRequests } from './TripChangeRequests'
import { useTripRequests } from './TripRequests'
import { useTripQuestions } from './TripQuestions'
import { RemindersCard } from './TripReminders'
import { MoneyCard } from './TripMoney'
import { useHasPlanner } from './RoomPlannerPage'
import { PlannerRow } from './PlannerRow'
import { GiftActionRow } from './TripGifts'
import { useVendorDueRows } from './VendorDue'
import { useOrganizerDateRows } from './OrganizerDatesDue'

// The organizer's Trip Control panel: what needs doing on the trip (Actions), then its guests in line order. The trip's rooms, price and payment schedule are set in the
// trip editor (steps 3 and 4).

export function ControlPanelPage() {
  const { id = '' } = useParams()
  const [trip, setTrip] = useState<OrganizerTrip | null>(null)
  const [rooms, setRooms] = useState<TripRoom[]>([])
  const [guestError, setGuestError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const toast = useToast()
  const admin = useAdminView()
  const [flyer, setFlyer] = useState(false)
  const [instagram, setInstagram] = useState(false)
  const toAdminView = useAdminFallback(id, 'control')
  // The room planner (issue #93) is a paid feature, for an organizer's own trips.
  const hasPlanner = useHasPlanner(id, admin)
  // A payment that looks like one already confirmed waits for the organizer's answer here.
  const [same, setSame] = useState<{
    name: string
    p: Payment
    resolve: (second: boolean) => void
  } | null>(null)
  /** Whether to count it: yes at once unless it looks like a confirmed payment already there, then the organizer says. */
  function countAnother(guest: Guest, amountCents: number, sentOn: string, exceptId?: string) {
    const p = confirmedLookalike(guest.payments, amountCents, sentOn, exceptId)
    if (!p) return Promise.resolve(true)
    return new Promise<boolean>((resolve) => setSame({ name: guest.firstName, p, resolve }))
  }

  useEffect(() => {
    Promise.all([api.getTrip(id, admin), api.getRooms(id, admin)])
      .then(([t, r]) => {
        setTrip(t)
        setRooms(r)
      })
      .catch((err) => toAdminView(err) || setError('This trip could not be loaded.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, admin])

  /** True when the change saved; otherwise the reason shows on the page and in any open dialog. */
  async function save(change: () => Promise<OrganizerTrip>): Promise<boolean> {
    return Boolean(await saveTrip(change))
  }
  /** The trip as saved, or null when the change didn't save (the reason shows on the page and in any open dialog). */
  async function saveTrip(change: () => Promise<OrganizerTrip>): Promise<OrganizerTrip | null> {
    setGuestError(null)
    try {
      const saved = await change()
      setTrip(saved)
      // The red count in the account menu drops what was just done.
      window.dispatchEvent(new Event('cc:actions-changed'))
      return saved
    } catch (err) {
      setGuestError(err instanceof Error ? err.message : 'That change did not save.')
      return null
    }
  }
  // Each change that saved says so in a toast, with Undo where it can be undone in one step.
  async function updateGuest(guest: Guest, update: GuestUpdate) {
    const saved = await save(() => api.updateGuest(id, guest.id, update))
    if (!saved) return false
    const name = guest.firstName
    if (update.dropOut)
      toast(
        guest.droppedOutAt
          ? {
              text: `${name}’s refund is now ${money(update.dropOut.refundCents)}. We emailed them.`,
            }
          : {
              text: `${name} dropped out. We emailed them.`,
              action: {
                label: 'Undo',
                onClick: () => void updateGuest(guest, { status: 'approved' }),
              },
            }
      )
    else if (update.offerSpot) toast({ text: `Spot offered to ${name}. We texted them.` })
    else if (update.withdrawOffer)
      toast({ text: `Offer to ${name} withdrawn. They’re back on the waitlist.` })
    else if (update.status === 'approved' && guest.status !== 'approved')
      toast({
        // An accept-first guest is emailed how to pay as they're accepted; Undo can't take that back.
        text:
          trip?.joinMode === 'accept_first'
            ? `${name} is on the trip. We emailed them how to pay.`
            : `${name} is on the trip.`,
        action: { label: 'Undo', onClick: () => void updateGuest(guest, { status: 'interested' }) },
      })
    else if (update.status === 'declined') toast({ text: `${name} was turned down.` })
    else if (update.status === 'interested' && guest.status !== 'interested')
      toast({ text: `${name} is back to waiting.` })
    else if (update.roomId !== undefined) toast({ text: `${name}’s room changed.` })
    else if (update.email !== undefined)
      toast({ text: `${name}’s email is now ${update.email}. Their next emails go there.` })
    else if (update.emailProblemSeen) toast({ text: `Noted. ${name} won’t get Travel HQ emails.` })
    else if (update.managedBy !== undefined) {
      const by = trip?.guests.find((g) => g.id === update.managedBy)
      // Undo puts back who handled it before, when that's someone who can be picked again.
      const before = guest.managedBy ? guest.managedBy.guestId : null
      toast({
        text: by
          ? `${by.firstName} now handles ${name}’s sign-up and payments.`
          : `${name} now handles their own sign-up and payments.`,
        ...(guest.managedBy && !before
          ? {}
          : {
              action: {
                label: 'Undo',
                onClick: () => void updateGuest(guest, { managedBy: before }),
              },
            }),
      })
    }
    return true
  }
  async function decidePayment(paymentId: string, decision: PaymentDecision) {
    const guest = trip?.guests.find((g) => g.payments.some((p) => p.id === paymentId))
    const payment = guest?.payments.find((p) => p.id === paymentId)
    // One transfer for several travelers is decided as one (issue #11).
    const members = trip && payment ? transferOf(trip, payment) : []
    if (
      guest &&
      payment &&
      members.length <= 1 &&
      decision.status === 'confirmed' &&
      payment.status !== 'confirmed' &&
      !(await countAnother(
        guest,
        decision.receivedPaymentAmount ?? payment.guestPaymentAmount,
        payment.sentOn,
        payment.id
      ))
    )
      return false
    const saved = await saveTrip(() => api.decidePayment(id, paymentId, decision))
    if (!saved || !guest || !payment) return Boolean(saved)
    // On a first come trip confirming may have given them the spot too: Undo gives it back first.
    const people = members.length > 1 ? members.map((m) => m.g) : [guest]
    const tookSpot = people.filter(
      (g) =>
        g.status !== 'approved' && saved.guests.find((x) => x.id === g.id)?.status === 'approved'
    )
    const undo = {
      label: 'Undo',
      onClick: async () => {
        for (const g of tookSpot)
          if (!(await save(() => api.updateGuest(id, g.id, { status: 'interested' })))) return
        // A forwarded receipt's payment marked not received goes back to how it was (it was never the guest's
        // word waiting for you); any other goes back to waiting.
        void decidePayment(paymentId, {
          status:
            payment.loggedBy === 'email' && decision.status === 'not_received'
              ? payment.status === 'refunded'
                ? 'reported'
                : payment.status
              : 'reported',
        })
      },
    }
    const who =
      members.length > 1
        ? `${payment.paidByName || guest.firstName} for ${people.map((g) => g.firstName).join(' and ')}`
        : guest.firstName
    const spot =
      tookSpot.length === 0
        ? ''
        : members.length > 1
          ? ` ${tookSpot.map((g) => g.firstName).join(' and ')} got a spot.`
          : ' They have a spot.'
    if (decision.status === 'confirmed') {
      const amount =
        decision.shares?.reduce((n, x) => n + x.receivedPaymentAmount, 0) ??
        decision.receivedPaymentAmount ??
        (members.length > 1
          ? members.reduce((n, m) => n + m.p.guestPaymentAmount, 0)
          : payment.guestPaymentAmount)
      toast({ text: `${money(amount)} from ${who} confirmed.${spot}`, action: undo })
    }
    const theirs = members.length > 1 ? `the payment from ${who}` : `${guest.firstName}’s payment`
    // The guest's word is emailed a minute later (the API waits), so Undo before then sends nothing.
    if (decision.status === 'not_received')
      toast({
        text: `Marked ${theirs} not received.${payment.loggedBy === 'organizer' ? '' : ' Email goes in a minute.'}`,
        action: undo,
      })
    else if (decision.status === 'reported')
      toast({ text: `${theirs[0].toUpperCase()}${theirs.slice(1)} is waiting again.` })
    return true
  }
  async function logPayment(guest: Guest, log: PaymentLog) {
    if (!(await countAnother(guest, log.receivedPaymentAmount, log.sentOn))) return false
    const saved = await saveTrip(() => api.logPayment(id, guest.id, log))
    if (!saved) return false
    // The API confirms the payment the guest already reported for that amount instead of adding one.
    const theirs =
      saved.guests.find((g) => g.id === guest.id)?.payments.length === guest.payments.length
    toast({
      text: theirs
        ? `${money(log.receivedPaymentAmount)} from ${guest.firstName} confirmed. It was the payment they reported.`
        : `${money(log.receivedPaymentAmount)} from ${guest.firstName} logged.`,
    })
    return true
  }
  async function addAdjustment(guest: Guest, input: BalanceAdjustmentInput) {
    const saved = await saveTrip(() => api.addAdjustment(id, guest.id, input))
    if (!saved) return false
    // The one that wasn't there before (not simply the newest: another organizer may have added one too); Undo takes
    // it back, which the guest's history keeps as removed.
    const before = new Set(guest.adjustments.map((a) => a.id))
    const added = saved.guests
      .find((g) => g.id === guest.id)
      ?.adjustments.find((a) => !before.has(a.id))
    toast({
      text: `${money(input.amountCents)} ${input.kind} for ${guest.firstName} added.`,
      ...(added
        ? {
            action: {
              label: 'Undo',
              onClick: () => void removeAdjustment({ ...guest, adjustments: [added] }, added.id),
            },
          }
        : {}),
    })
    return true
  }
  async function removeAdjustment(guest: Guest, adjustmentId: string) {
    const a = guest.adjustments.find((x) => x.id === adjustmentId)
    const saved = await save(() => api.removeAdjustment(id, adjustmentId))
    if (saved && a)
      toast({ text: `${money(a.amountCents)} ${a.kind} for ${guest.firstName} removed.` })
    return saved
  }
  // A room that costs more or less than the guest signed (issue #30): the difference as a charge or credit, or left.
  async function settleRoomPrice(guest: Guest, adjust: boolean) {
    const diff = guest.roomPriceDiffCents
    const saved = await saveTrip(() => api.settleRoomPrice(id, guest.id, adjust))
    if (!saved) return false
    toast({
      text: adjust
        ? `${money(Math.abs(diff))} ${diff > 0 ? 'charge' : 'credit'} for ${guest.firstName} added.`
        : `${guest.firstName}’s balance stays as signed.`,
    })
    return true
  }
  async function matchReceipt(r: ForwardedReceiptItem, input: MatchReceiptInput) {
    const guest = trip?.guests.find((g) => g.id === input.guestId)
    if (guest && !(await countAnother(guest, input.amountCents, input.sentOn))) return false
    const saved = await saveTrip(() => api.matchReceipt(id, r.id, input))
    if (!saved || !guest) return Boolean(saved)
    // On a first come trip, confirming may have given them a spot too.
    const spot =
      guest.status !== 'approved' &&
      saved.guests.find((g) => g.id === guest.id)?.status === 'approved'
        ? ' They have a spot.'
        : ''
    toast({
      text: input.confirm
        ? `${money(input.amountCents)} from ${guest.firstName} confirmed.${spot}`
        : `${money(input.amountCents)} receipt matched to ${guest.firstName}.`,
    })
    return true
  }
  async function dismissReceipt(r: ForwardedReceiptItem, reason: DismissReceiptReason) {
    const saved = await save(() => api.dismissReceipt(id, r.id, reason))
    if (saved) toast({ text: 'Receipt dismissed.' })
    return saved
  }
  async function forgetSender(guest: Guest, senderId: string) {
    const s = trip?.receipts.senders.find((x) => x.id === senderId)
    const saved = await save(() => api.forgetReceiptSender(id, senderId))
    if (saved && s)
      toast({ text: `Receipts from ${s.address} won’t be filed on ${guest.firstName} now.` })
    return saved
  }
  // An organizer taking a spot on their own trip, and giving it back (issue #53).
  async function goingToo(input: OrganizerGoingInput) {
    const saved = await save(() => api.goingToo(id, input))
    if (saved)
      toast({
        text: 'You’re on the trip. You took a spot.',
        action: { label: 'Undo', onClick: () => void notGoing() },
      })
    return saved
  }
  async function notGoing() {
    const saved = await save(() => api.notGoing(id))
    if (saved) toast({ text: 'You gave up your spot.' })
    return saved
  }
  // Gifting a spot (issue #124): a private link that holds one, cancelling it, and covering someone already on the trip.
  // Its dialog says it's wrapped, in place of the form (no toast, which would cover Copy link on a phone).
  function giveGift(input: GiftInput) {
    return saveTrip(() => api.giveGift(id, input))
  }
  async function cancelGift(gift: TripGift) {
    const saved = await save(() => api.cancelGift(id, gift.id))
    if (saved) toast({ text: `${gift.name}’s gift is cancelled. Its spot is open again.` })
    return saved
  }
  async function giftGuest(guest: Guest) {
    const saved = await save(() => api.giftGuest(id, guest.id))
    if (saved) toast({ text: `${guest.firstName}’s spot is covered. We emailed them.` })
    return saved
  }
  // A guest added by mistake, gone completely (issue #131). Their Details closes, since they're no longer on the trip.
  async function removeGuest(guest: Guest) {
    const saved = await save(() => api.removeGuest(id, guest.id))
    if (saved) toast({ text: `${guest.firstName} was removed from the trip. We emailed them.` })
    return saved
  }
  const handlers = {
    onRoomPrice: settleRoomPrice,
    onUpdate: updateGuest,
    onDecide: decidePayment,
    onLog: logPayment,
    onAdjust: addAdjustment,
    onRemoveAdjustment: removeAdjustment,
    onForgetSender: forgetSender,
    ...(admin ? {} : { onGiftGuest: giftGuest, onRemoveGuest: removeGuest }),
  }
  const receiptHandlers = { onMatchReceipt: matchReceipt, onDismissReceipt: dismissReceipt }
  // Guests' questions (issue #13): the organizer's to answer, so not on the admin's read-only view.
  const questions = useTripQuestions(admin ? null : trip)
  // Guests' trip change requests (issue #82), the organizer's to work, so not on the admin's read-only view either.
  const changes = useTripChangeRequests(admin ? null : trip)
  // Requests to guests (issue #18): the answers are the organizers' alone, never on the admin's read-only view.
  const requests = useTripRequests(admin ? null : trip)
  // The save the date's Interested list (issue #47), the organizer's to work.
  const interest = useTripInterest(admin ? null : trip, setTrip)
  const vendors = useVendorDueRows(admin ? null : trip, setTrip, setGuestError)
  const organizerDates = useOrganizerDateRows(admin ? null : trip, setTrip, setGuestError)

  if (error) return <p className="p-8 text-body">{error}</p>
  if (!trip) return <div className="min-h-screen bg-ground" aria-busy="true" />
  const planner =
    rooms.length >= 2 && (admin || hasPlanner !== null)
      ? {
          tripId: id,
          admin,
          locked: !admin && !hasPlanner,
        }
      : null

  return (
    <div className="min-h-screen bg-ground pb-16 text-ink">
      <HelpButton page="control" tripId={id} />
      <header className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-3 px-5 py-4">
        <Logo />
        <div className="flex items-center gap-3">
          <Link
            to={admin ? '/admin/trips' : '/organize'}
            aria-label={admin ? 'Manage Trips' : 'Your trips'}
            className={`${admin ? 'inline-flex' : 'hidden sm:inline-flex'} min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-royal px-2.5 font-semibold text-royal hover:bg-royal-pale sm:px-4`}
          >
            {/* On a phone the buttons show their icons only, so the header stays on one line. An organizer's way
                back is in the account menu there. The flyer is in Advertise your trip, above Actions. */}
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{admin ? 'Manage Trips' : 'Your trips'}</span>
          </Link>
          {/* Straight to the trip editor, without going back to Your trips (owner's decision, 2026-11-21). */}
          <Link
            to={admin ? `/admin/trips/${id}/edit` : `/organize/${id}`}
            aria-label={admin ? 'View trip' : 'Edit trip'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-royal px-2.5 font-semibold text-royal hover:bg-royal-pale sm:px-4"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{admin ? 'View trip' : 'Edit trip'}</span>
          </Link>
          {/* An organizer's owners and organizers are in the Danger zone; an admin seats itself here. */}
          {admin && (
            <Link
              to={`/admin/trips/${id}/people`}
              aria-label="People"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-royal bg-royal px-2.5 font-semibold text-white hover:bg-royal-dark sm:px-4"
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">People</span>
            </Link>
          )}
          <AccountMenu />
        </div>
      </header>
      {flyer && <FlyerDialog trip={trip} onClose={() => setFlyer(false)} />}
      {instagram && <InstagramDialog trip={trip} onClose={() => setInstagram(false)} />}

      <main className="mx-auto flex max-w-[960px] flex-col gap-6 px-5">
        <div>
          <p className="text-sm font-semibold text-muted">Trip Control panel</p>
          <h1 className="text-3xl font-extrabold">{trip.name}</h1>
        </div>

        {admin && <AdminViewNote tripId={id} />}
        {guestError && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {guestError}
          </p>
        )}
        {!admin && (
          <TripLinkCard
            trip={trip}
            onFlyer={() => setFlyer(true)}
            onInstagram={() => setInstagram(true)}
          />
        )}
        {/* What needs the organizer is theirs to do, not an admin's. */}
        {!admin && (
          <ActionsCard
            trip={trip}
            rooms={rooms}
            {...handlers}
            {...receiptHandlers}
            questionRows={[
              // A trip not published yet: what it still misses (issue #181). Sample trips are always published.
              ...(trip.published
                ? []
                : [<ReadinessActionRow key="readiness" tripId={trip.id} r={readinessOf(trip)} />]),
              ...vendors.actionRows,
              ...organizerDates.actionRows,
              // A gift nobody claimed in a week (issue #124).
              ...giftsWaiting(trip).map((g) => (
                <GiftActionRow key={`gift-${g.id}`} gift={g} onCancel={cancelGift} />
              )),
              ...interest.actionRows,
              ...changes.actionRows,
              ...requests.actionRows,
              ...questions.actionRows,
            ]}
            error={guestError}
          />
        )}
        {!admin && <AnnouncementsCard trip={trip} />}
        {/* After Announcements: Request a feature and who runs the trip (owner's picks, 2026-10-31 and 2026-11-30). */}
        {!admin && <PeopleStrip tripId={trip.id} />}
        {/* A vendor cost changed there can change Actions (issue #116), so the trip reloads. */}
        <MoneyCard
          trip={trip}
          onExpensesChange={() => void api.getTrip(id, admin).then(setTrip, () => undefined)}
        />
        {planner && <PlannerRow {...planner} />}
        <GuestsCard
          trip={trip}
          rooms={rooms}
          {...handlers}
          error={guestError}
          {...(admin
            ? {}
            : {
                onGoing: goingToo,
                onNotGoing: notGoing,
                onGiveGift: giveGift,
                onCancelGift: cancelGift,
              })}
        />
        {changes.card}
        {interest.card}
        {/* Order below Manage Guests: owner's decision, 2026-11-30. */}
        {requests.card}
        {!admin && <RemindersCard trip={trip} />}
        {questions.card}
        <TripLogCard trip={trip} />
        {/* Below everything, owners only (owner's decision, 2026-10-30); the admin never deletes a trip. */}
        {!admin && (
          <DangerZone tripId={trip.id} tripName={trip.name} trip={trip} onTrip={setTrip} />
        )}
      </main>
      {same && (
        <ConfirmDialog
          title="Count it as a second payment?"
          confirmLabel="Yes, a second payment"
          onConfirm={() => {
            same.resolve(true)
            setSame(null)
          }}
          onCancel={() => {
            same.resolve(false)
            setSame(null)
          }}
        >
          <p>
            {same.name} already has{' '}
            {money(same.p.receivedPaymentAmount ?? same.p.guestPaymentAmount)} confirmed, sent{' '}
            {shortDate(same.p.sentOn)}. If it’s the same money, cancel so it isn’t counted twice.
          </p>
        </ConfirmDialog>
      )}
    </div>
  )
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })

const smallOutlined =
  'inline-flex min-h-[44px] items-center rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale'

/** A guest's spot: accept, put back, turn down (a paid guest needs "Refund sent" ticked), or undo. */
export function Spot({
  guest: g,
  full,
  payFirst,
  refundPolicy,
  onUpdate,
  row = false,
  collectsPayments = true,
  methods = [],
}: {
  guest: Guest
  full: boolean
  payFirst: boolean
  /** False on a trip that doesn't collect payments (issue #153): no word about payments or refunds. */
  collectsPayments?: boolean
  /** The trip's ways to pay, to say on a drop-out what went to someone else, like a resort (issue #154). */
  methods?: PaymentMethod[]
  /** The refund terms the trip's guests signed, for working out a drop-out's refund. */
  refundPolicy: RefundPolicy
  onUpdate: (guest: Guest, update: GuestUpdate) => void
  /** Buttons side by side (the Details layouts under review), not stacked. */
  row?: boolean
}) {
  const admin = useAdminView()
  // Where they stand (a label, with a word on their payment), then the buttons that change it (owner's decision,
  // 2026-10-26: the status never sits among the buttons as if it were one).
  const paid = g.payments.some((p) => p.status === 'confirmed')
  const reported = g.payments.some((p) => p.status === 'reported')
  const payment = !collectsPayments
    ? null
    : g.spotPaidAt
      ? `Paid ${when(g.spotPaidAt)}`
      : reported
        ? 'Says they paid'
        : paid
          ? 'Part paid'
          : 'Waiting on payment'
  const waiting = !g.signedAt
    ? 'Not signed'
    : payFirst && !paid
      ? 'Waiting on payment'
      : full
        ? paid
          ? 'Trip full: refund them'
          : 'Trip full'
        : null
  const [label, detail, actions] =
    g.status === 'declined' && g.droppedOutAt
      ? [
          'Dropped out',
          collectsPayments ? `${money(g.dropOutRefundCents ?? 0)} refunded` : null,
          <>
            {collectsPayments && (
              <DropOut
                guest={g}
                refundPolicy={refundPolicy}
                onUpdate={onUpdate}
                methods={methods}
              />
            )}
            <button
              type="button"
              onClick={() => onUpdate(g, { status: 'interested' })}
              className={smallOutlined}
            >
              Undo
            </button>
          </>,
        ]
      : g.status === 'declined'
        ? [
            'Turned down',
            g.refundSentAt ? `Refund sent ${when(g.refundSentAt)}` : null,
            <button
              type="button"
              onClick={() => onUpdate(g, { status: 'interested' })}
              className={smallOutlined}
            >
              Undo
            </button>,
          ]
        : g.status === 'approved'
          ? [
              'Accepted',
              payment,
              <>
                <PutBack
                  name={g.firstName}
                  payments={collectsPayments}
                  onPutBack={() => onUpdate(g, { status: 'interested' })}
                />
                <TurnDown guest={g} onUpdate={onUpdate} />
                {/* An organizer going on their own trip uses Not going instead. */}
                {!g.organizer && (
                  <DropOut
                    guest={g}
                    refundPolicy={refundPolicy}
                    onUpdate={onUpdate}
                    collectsPayments={collectsPayments}
                    methods={methods}
                  />
                )}
              </>,
            ]
          : [
              // A spot opens to any guest who signed and, where guests pay first, whose payment arrived: on a first
              // come trip that is someone put back to waiting, or waiting when a spot freed up.
              'Waiting',
              g.refundSentAt
                ? `Refund sent ${when(g.refundSentAt)}`
                : g.waitlistedAt && !g.offeredAt
                  ? 'On the waitlist'
                  : waiting,
              <>
                {!waiting && (
                  <button
                    type="button"
                    onClick={() => onUpdate(g, { status: 'approved' })}
                    className={smallOutlined}
                  >
                    Accept
                  </button>
                )}
                {g.offeredAt && !paid && !reported && (
                  <WithdrawOffer guest={g} onUpdate={onUpdate} />
                )}
                <TurnDown guest={g} onUpdate={onUpdate} />
              </>,
            ]
  return (
    <span className="flex flex-col items-start gap-2 text-sm">
      <span>
        <span className={`font-semibold ${g.status === 'approved' ? 'text-royal' : 'text-ink'}`}>
          {label}
        </span>
        {detail && <span className="text-muted"> · {detail}</span>}
      </span>
      {!admin && (
        <span
          className={`flex ${row ? 'flex-row flex-wrap items-start gap-2' : 'flex-col items-start gap-1'}`}
        >
          {actions}
        </span>
      )}
    </span>
  )
}

/** Taking an accepted guest's spot away asks first, in a modal. */
function PutBack({
  name,
  payments,
  onPutBack,
}: {
  name: string
  /** The trip collects payments, so they have some recorded. */
  payments: boolean
  onPutBack: () => void
}) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className={smallOutlined}>
        Move back to waiting
      </button>
      {asking && (
        <ConfirmDialog
          title={`Move ${name} back to waiting?`}
          confirmLabel="Move back to waiting"
          onConfirm={() => {
            setAsking(false)
            onPutBack()
          }}
          onCancel={() => setAsking(false)}
        >
          <p>They lose their spot.{payments && ' Their payments stay recorded.'}</p>
        </ConfirmDialog>
      )}
    </>
  )
}

/** Taking back a spot offered from the waitlist asks first, in a modal: the guest gets a text. */
function WithdrawOffer({
  guest: g,
  onUpdate,
}: {
  guest: Guest
  onUpdate: (guest: Guest, update: GuestUpdate) => void
}) {
  const [asking, setAsking] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className={smallOutlined}>
        Withdraw offer
      </button>
      {asking && (
        <ConfirmDialog
          title={`Withdraw ${g.firstName}’s offer?`}
          confirmLabel="Withdraw offer"
          onConfirm={() => {
            setAsking(false)
            onUpdate(g, { withdrawOffer: true })
          }}
          onCancel={() => setAsking(false)}
        >
          <p>
            They go back on the waitlist and can’t pay until you offer them a spot again. We text
            them.
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}

/**
 * Turning a guest down takes a second tap. A guest whose payment arrived is owed a full refund, so the organizer
 * ticks "Refund sent" first (owner's decision, 2026-10-21). Travel HQ records it and moves no money.
 */
function TurnDown({
  guest: g,
  onUpdate,
}: {
  guest: Guest
  onUpdate: (guest: Guest, update: GuestUpdate) => void
}) {
  const [asking, setAsking] = useState(false)
  const [refunded, setRefunded] = useState(false)
  const paid = g.payments.some((p) => p.status === 'confirmed')
  const reported = g.payments.some((p) => p.status === 'reported')
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className={smallOutlined}>
        Turn down
      </button>
      {asking && (
        <ConfirmDialog
          title={`Turn ${g.firstName} down?`}
          confirmLabel="Turn down"
          disabled={paid && !refunded}
          onConfirm={() => {
            setAsking(false)
            onUpdate(g, { status: 'declined', ...(paid ? { refundSent: true } : {}) })
          }}
          onCancel={() => {
            setAsking(false)
            setRefunded(false)
          }}
        >
          {paid ? (
            <>
              <p>
                {g.firstName} paid
                {g.terms ? ` ${money(g.terms.paidCents)}` : ''}, so they get everything back. Send
                the refund first, then tick the box.
              </p>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-royal-pale px-4 py-3 text-ink">
                <input
                  type="checkbox"
                  checked={refunded}
                  onChange={(e) => setRefunded(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-royal"
                />
                <span>Refund sent</span>
              </label>
            </>
          ) : reported ? (
            <p>
              {g.firstName} says they paid. If it arrived, confirm it first so the refund is
              recorded.
            </p>
          ) : (
            <p>They come off the trip. You can undo this.</p>
          )}
        </ConfirmDialog>
      )}
    </>
  )
}

/**
 * An accepted guest dropping out (owner's decisions, 2026-12-06), or changing the refund of one who did. The refund
 * starts from what arrived and the refund terms they signed: everything but the deposit (the first payment) on a trip
 * that keeps it, nothing on one that refunds only once the spot is filled. The organizer can change it, never above what
 * arrived, and ticks that they sent it. A guest whose spot was a gift and who paid nothing just comes off the trip.
 * Travel HQ records it and moves no money.
 */
function DropOut({
  guest: g,
  refundPolicy,
  onUpdate,
  collectsPayments = true,
  methods,
}: {
  guest: Guest
  refundPolicy: RefundPolicy
  onUpdate: (guest: Guest, update: GuestUpdate) => void
  /** False on a trip that doesn't collect payments (issue #153): nothing to refund. */
  collectsPayments?: boolean
  methods: PaymentMethod[]
}) {
  const again = Boolean(g.droppedOutAt)
  const arrived = g.payments
    .filter((p) => p.status === 'confirmed')
    .reduce((n, p) => n + (p.receivedPaymentAmount ?? 0), 0)
  const deposit = Math.min(arrived, g.terms?.firstInstallmentCents ?? 0)
  // What they paid a way that isn't for the first payment, on a trip that splits them (issue #154): payments 3 and 4
  // to the resort went to the resort, not to the organizer.
  const elsewhere = new Map<string, number>()
  if (splitsWaysToPay(methods) || methods.some((m) => m.payee))
    for (const p of g.payments.filter((x) => x.status === 'confirmed')) {
      const m =
        methods.find((x) => paymentMethodLabel(x) === p.method) ??
        methods.find((x) => paymentMethodName(x) === p.method.split(' · ')[0])
      // With someone else in the plan, only their ways count; before, a way not for payment 1 (issue #154).
      const toOthers = methods.some((x) => x.payee)
      if (m && (toOthers ? m.payee : !usedForPayment(m, 1))) {
        const where = m.payee ?? paymentMethodName(m)
        elsewhere.set(where, (elsewhere.get(where) ?? 0) + (p.receivedPaymentAmount ?? 0))
      }
    }
  const suggested = again
    ? (g.dropOutRefundCents ?? 0)
    : refundPolicy === 'first_payment_kept'
      ? arrived - deposit
      : 0
  const [asking, setAsking] = useState(false)
  const [text, setText] = useState(dollarsFor(suggested))
  const [sent, setSent] = useState(false)
  const reported = g.payments.some((p) => p.status === 'reported')
  // Nothing to refund: a gifted spot nobody paid toward, or a trip that doesn't collect payments.
  const gift = !collectsPayments || ((g.terms?.giftCents ?? 0) > 0 && arrived === 0)
  const refund = centsFrom(text)
  const problem =
    text.trim() && !/^\$?\s*[\d,]*(\.\d{0,2})?$/.test(text.trim())
      ? 'Type an amount, like 450.'
      : refund > arrived
        ? `That’s more than ${g.firstName} paid (${money(arrived)}).`
        : null
  const name = g.firstName
  // Money going out now needs the tick: all of it the first time, the extra when a refund grows later.
  const before = again ? (g.dropOutRefundCents ?? 0) : 0
  const sending = gift || problem ? 0 : refund - before
  const close = () => {
    setAsking(false)
    setSent(false)
    setText(dollarsFor(suggested))
  }
  const row = (what: string, amount: string, strong = false) => (
    <div
      className={`flex justify-between gap-3 ${strong ? 'border-t border-royal/20 pt-1.5 font-bold' : ''}`}
    >
      <span>{what}</span>
      <span>{amount}</span>
    </div>
  )
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className={smallOutlined}>
        {again ? 'Change refund' : 'Dropped out'}
      </button>
      {asking && (
        <ConfirmDialog
          title={again ? `Change ${name}’s refund?` : `${name} dropped out?`}
          confirmLabel={again ? 'Save refund' : 'Record drop-out'}
          disabled={reported || Boolean(problem) || (sending > 0 && !sent)}
          onConfirm={() => {
            close()
            onUpdate(g, { dropOut: { refundCents: gift ? 0 : refund } })
          }}
          onCancel={close}
        >
          {reported ? (
            <p>
              {name} says they sent a payment. Confirm it or mark it not received first, so the
              refund is right.
            </p>
          ) : gift ? (
            <p>
              {collectsPayments
                ? `${name}’s spot was a gift, so there’s nothing to refund. They come off the trip and their spot opens.`
                : `${name} comes off the trip and their spot opens. We email them that they’re off the trip.`}
            </p>
          ) : (
            <>
              <p>
                {again
                  ? `Record a refund you sent ${name} later, like once someone took their spot.`
                  : refundPolicy === 'first_payment_kept'
                    ? `Your trip keeps the deposit, the first payment (${money(g.terms?.firstInstallmentCents ?? 0)}), when someone drops out. The rest goes back.`
                    : 'Your trip gives money back to someone who drops out only once you fill their spot, and only as much as the new person pays for it.'}
              </p>
              <div className="flex flex-col gap-1.5 rounded-xl bg-royal-pale px-4 py-3 text-ink">
                {row(`${name} paid`, money(arrived))}
                {again
                  ? row('Refunded so far', money(g.dropOutRefundCents ?? 0), true)
                  : refundPolicy === 'first_payment_kept'
                    ? [
                        <span key="d">{row('Deposit you keep', `−${money(deposit)}`)}</span>,
                        <span key="r">{row('Refund', money(arrived - deposit), true)}</span>,
                      ]
                    : row('Refund now', money(0), true)}
              </div>
              {[...elsewhere].map(([where, cents]) => (
                <p key={where} className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
                  <strong>
                    {money(cents)} of what {name} paid went to {where},
                  </strong>{' '}
                  not to you. Ask {where} about that part.
                </p>
              ))}
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Refund you’re sending
                <Money value={text} onChange={setText} />
                {problem ? (
                  <span className="font-semibold text-[#B42318]">{problem}</span>
                ) : (
                  <span className="font-normal text-muted">
                    Worked out from {name}’s payments and their agreement. You can change it, never
                    above what they paid.
                  </span>
                )}
              </label>
              {sending > 0 && (
                <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-royal-pale px-4 py-3 text-ink">
                  <input
                    type="checkbox"
                    checked={sent}
                    onChange={(e) => setSent(e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-royal"
                  />
                  <span>
                    I sent {name} {money(sending)}
                  </span>
                </label>
              )}
              <p className="text-sm text-muted">
                {again
                  ? `We email ${name} the new amount.`
                  : `${name} comes off the trip and their spot opens. We email them what they paid, what you kept and what you sent back.`}
              </p>
            </>
          )}
        </ConfirmDialog>
      )}
    </>
  )
}

/** The agreement a guest signed, exactly as they saw it, with when and from where. */
export function SignedCopy({
  tripId,
  guest,
  onClose,
}: {
  tripId: string
  guest: Guest
  onClose: () => void
}) {
  const [copy, setCopy] = useState<SignedAgreement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const admin = useAdminView()
  useEffect(() => {
    api
      .getGuestAgreement(tripId, guest.id, admin)
      .then(setCopy)
      .catch(() => setError('The signed copy could not be loaded.'))
  }, [tripId, guest.id, admin])
  // The agreement's text is a title, then sections ("1. The trip", a line break, its words) between blank lines.
  const blocks = (copy?.text ?? '').split(/\n\n+/)
  const proof = 'grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm'
  return (
    <Dialog title={`${guest.firstName}’s signed agreement`} onClose={onClose}>
      {error && (
        <p role="alert" className="font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      {copy && (
        <div className="flex flex-col gap-4">
          <p className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
            Signed by typing <strong>&ldquo;{copy.typedName}&rdquo;</strong> on{' '}
            {when(copy.signedAt)}.
          </p>
          <article className="flex flex-col gap-3 rounded-xl border border-rule p-4 text-[15px] text-body">
            {blocks.map((b, i) => {
              const [first, ...rest] = b.split('\n')
              if (i === 0)
                return (
                  <h3 key={i} className="font-display text-lg font-extrabold text-ink">
                    {first}
                  </h3>
                )
              return /^\d+\.\s/.test(first) && rest.length ? (
                <section key={i}>
                  <h4 className="font-semibold text-ink">{first}</h4>
                  <p className="whitespace-pre-line">{rest.join('\n')}</p>
                </section>
              ) : (
                <p key={i} className="whitespace-pre-line">
                  {b}
                </p>
              )
            })}
          </article>
          <section className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
            <h3 className="mb-2 text-sm font-semibold">Proof of signing</h3>
            <dl className={proof}>
              <dt className="text-muted">Signed</dt>
              <dd>{when(copy.signedAt)}</dd>
              <dt className="text-muted">Name typed</dt>
              <dd>{copy.typedName}</dd>
              <dt className="text-muted">From</dt>
              <dd className="break-all">{copy.ipAddress || 'An unknown address'}</dd>
              <dt className="text-muted">Browser</dt>
              <dd className="break-all">{copy.userAgent || 'Unknown'}</dd>
              <dt className="text-muted">Version</dt>
              <dd>{copy.templateVersion}</dd>
              <dt className="text-muted">Fingerprint</dt>
              <dd className="break-all font-mono text-xs">{copy.textHash}</dd>
            </dl>
          </section>
        </div>
      )}
    </Dialog>
  )
}

/**
 * Undoing a confirmed payment loses the guest's place in line (confirming again stamps a new time), so it takes a
 * second tap that says so.
 */
export function UndoConfirm({
  onUndo,
  warning = 'They lose their place in line.',
  label = 'Undo',
  title = 'Undo this payment?',
  reasonFor,
}: {
  onUndo: (reason: string) => void
  warning?: string
  label?: string
  title?: string
  /** Marking a guest's payment not received: asks why (optional), for the email they get. Their first name. */
  reasonFor?: string
}) {
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="inline-flex min-h-[44px] items-center rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale"
      >
        {label}
      </button>
      {asking && (
        <ConfirmDialog
          title={title}
          confirmLabel={label === 'Undo' ? 'Undo payment' : label}
          onConfirm={() => {
            setAsking(false)
            onUndo(reason.trim())
          }}
          onCancel={() => setAsking(false)}
        >
          <p>{warning}</p>
          {reasonFor && <NotReceivedReason who={reasonFor} value={reason} onChange={setReason} />}
        </ConfirmDialog>
      )}
    </>
  )
}

/**
 * Why a payment didn't arrive (owner's decisions, 2026-11-05): optional, and emailed to the guest a minute after it's
 * marked, so the toast's Undo can call the email off.
 */
export function NotReceivedReason({
  who,
  value,
  onChange,
}: {
  who: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
      Add a quick note for {who} explaining what happened.
      <textarea
        rows={3}
        className="min-h-[88px] rounded-lg border border-[#5B6B80] bg-white px-3 py-2 text-base font-normal text-ink focus:outline-none focus:ring-2 focus:ring-royal"
        value={value}
        maxLength={200}
        placeholder="Optional"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
