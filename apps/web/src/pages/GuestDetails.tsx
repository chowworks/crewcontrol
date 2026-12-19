// A guest's Details dialog in Trip Control (owner's choice, 2026-10-26, "option B"): contact info in a purple panel,
// what's paid on one line, then two tabs, Payments and Trip Status & Room.
import type { Guest, Payment, TripRoom } from '@cc/types'
import { Gift, Lock } from 'lucide-react'
import { useState } from 'react'
import { useAdminView } from '@/components/AdminView'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Dialog } from '@/components/Dialog'
import { money } from '@/lib/format'
import { shown, totalDueCents } from '@/lib/payments'
import { AdjustmentLine } from './AdjustBalance'
import { Spot } from './ControlPanelPage'
import { Contact, PaymentLine, type DetailsProps } from './TripGuests'
import { GuestAnswers } from './RequestParts'
import { GiftAd, useGiftsOn } from './TripGifts'
import { PaidTag } from '@/components/PaidTag'

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

const outlined =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale'

/** The parts of the dialog: the payments list, Log a payment, the room choice, and the buttons to other dialogs. */
function useParts(props: DetailsProps) {
  const {
    g,
    trip,
    rooms,
    onUpdate,
    onDecide,
    onRead,
    onHistory,
    onReview,
    onLogOpen,
    onAdjustOpen,
    onRemoveAdjustment,
    onGiftGuest,
    onClose,
  } = props
  const admin = useAdminView()
  const canLog =
    !admin &&
    g.status !== 'declined' &&
    !(trip.joinMode === 'accept_first' && g.status !== 'approved') &&
    g.signedAt
  const logButton = canLog ? (
    <button
      type="button"
      onClick={() => {
        onClose()
        onLogOpen(g)
      }}
      className={outlined}
    >
      Log a payment
    </button>
  ) : null
  // A credit or charge sits beside the signed price (issue #17), so only a guest who signed has one.
  const adjustButton =
    !admin && g.status !== 'declined' && g.terms ? (
      <button
        type="button"
        onClick={() => {
          onClose()
          onAdjustOpen(g)
        }}
        className={outlined}
      >
        {trip.addOns.length ? 'Add a charge, credit or add-on' : 'Add a charge or credit'}
      </button>
    ) : null
  // "Gift this spot" (issue #124): an organizer covers what a guest who signed has left to pay, in their own name.
  const [gifting, setGifting] = useState(false)
  // A paid feature (owner's decision, 2026-12-06): without it the button shows a lock and opens what gifting does.
  const giftsOn = useGiftsOn(trip.id)
  const left = g.terms ? totalDueCents(g.terms) - g.terms.paidCents - g.terms.pendingCents : 0
  const giftButton =
    !admin &&
    onGiftGuest &&
    giftsOn !== null &&
    g.status !== 'declined' &&
    !g.organizer &&
    // Removed as an organizer: they sign the agreement before their spot can be gifted.
    !g.mustSign &&
    g.terms &&
    left > 0 ? (
      <span className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setGifting(true)} className={outlined}>
          {giftsOn ? (
            <Gift className="mr-2 h-5 w-5" aria-hidden="true" />
          ) : (
            <Lock className="mr-2 h-5 w-5" aria-hidden="true" />
          )}
          Gift this spot
        </button>
        <PaidTag locked={!giftsOn} />
      </span>
    ) : null
  const giftConfirm =
    gifting && !giftsOn ? (
      <GiftAd onClose={() => setGifting(false)} />
    ) : gifting && onGiftGuest ? (
      <ConfirmDialog
        title={`Gift ${g.firstName}’s spot?`}
        confirmLabel="Gift this spot"
        onConfirm={() => {
          setGifting(false)
          void onGiftGuest(g)
        }}
        onCancel={() => setGifting(false)}
      >
        <p>
          You cover the {money(left)} {g.firstName} has left to pay, as a gift from you. It counts
          as money you put in. What they paid already stays paid.
        </p>
        <p className="mt-2">We email {g.firstName} that their spot is covered.</p>
      </ConfirmDialog>
    ) : null
  // One transaction history (owner's call, 2026-10-29): payments, credits and charges together, oldest first.
  const lines = [
    ...g.payments.filter(shown.payment).map((p) => ({ at: p.reportedAt, p, a: null })),
    ...g.adjustments.filter(shown.adjustment).map((a) => ({ at: a.createdAt, p: null, a })),
  ].sort((x, y) => x.at.localeCompare(y.at))
  const list = (
    <>
      {lines.length > 0 ? (
        <ul>
          {lines.map(({ p, a }) =>
            a ? (
              <AdjustmentLine
                key={a.id}
                a={a}
                g={g}
                onRemove={onRemoveAdjustment}
                readOnly={admin}
              />
            ) : (
              <PaymentLine
                key={p.id}
                p={p as Payment}
                g={g}
                tripId={trip.id}
                onReview={() => {
                  onClose()
                  onReview(g, p as Payment)
                }}
                onDecide={onDecide}
              />
            )
          )}
        </ul>
      ) : (
        <p className="text-sm text-muted">
          {trip.joinMode === 'accept_first' && g.status !== 'approved'
            ? 'They see how to pay you once you accept them.'
            : 'No payments yet.'}
        </p>
      )}
    </>
  )
  const room =
    rooms.length > 0 ? (
      <div>
        <select
          className="min-h-[44px] w-full rounded-lg border border-rule bg-white px-2"
          value={g.roomId ?? ''}
          onChange={(e) => onUpdate(g, { roomId: e.target.value || null })}
          aria-label={`Room for ${g.firstName}`}
          disabled={admin || g.status === 'declined'}
        >
          <option value="">No room yet</option>
          {rooms
            .filter((r: TripRoom) => r.id)
            .map((r: TripRoom) => (
              <option key={r.id} value={r.id}>
                {r.name} (
                {trip.guests.some((x) => x.roomId === r.id && x.wholeRoom)
                  ? 'one guest’s alone'
                  : `${trip.guests.filter((x) => x.roomId === r.id).length}/${r.capacity}`}
                )
              </option>
            ))}
        </select>
        {g.wholeRoom && (
          <span className="mt-1 block text-sm font-semibold text-royal">Room to themselves</span>
        )}
        {g.roomNote && (
          <span className="mt-1 block text-sm text-muted">Share with: {g.roomNote}</span>
        )}
      </div>
    ) : null
  const records = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => {
          onClose()
          onHistory(g)
        }}
        className={outlined}
      >
        History
      </button>
      {/* A trip that doesn't collect payments has no agreement to sign (issue #153). */}
      {!trip.collectsPayments ? null : g.signedAt ? (
        <button
          type="button"
          onClick={() => {
            onClose()
            onRead(g)
          }}
          className={outlined}
        >
          Signed agreement
        </button>
      ) : (
        <span className="self-center text-sm text-muted">
          {g.organizer ? 'Organizer: no agreement to sign' : 'Agreement not signed'}
        </span>
      )}
    </div>
  )
  return { logButton, adjustButton, giftButton, giftConfirm, list, room, records }
}

/**
 * What's paid on one line (owner's call, 2026-10-26): the amount paid, a slim bar, and what's left. The fill fades
 * from deep to royal purple; the words carry the meaning for screen readers. With credits or charges, what they owe in
 * all is the signed price with those, and a line under it says so.
 */
function PaidBar({
  terms,
  organizer = false,
}: {
  terms: NonNullable<Guest['terms']>
  /** An organizer going on their own trip (issue #53), who signed nothing. */
  organizer?: boolean
}) {
  const due = totalDueCents(terms)
  const pct = due ? Math.min(100, Math.round((terms.paidCents / due) * 100)) : 0
  return (
    <div className="mb-4">
      <h3 className="mb-1.5 text-sm font-semibold text-muted">Paid so far</h3>
      <div className="flex items-center gap-3 text-sm">
        <span className="whitespace-nowrap font-semibold text-ink">
          {money(terms.paidCents)} <span className="font-normal text-muted">of {money(due)}</span>
        </span>
        <span
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${money(terms.paidCents)} of ${money(due)} paid`}
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-royal-pale"
        >
          <span
            className="block h-full rounded-full bg-gradient-to-r from-royal-dark to-royal"
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className="whitespace-nowrap text-muted">{money(terms.balanceCents)} left</span>
      </div>
      {organizer ? (
        <p className="mt-1 text-sm text-muted">
          Organizer, no agreement: what they owe is the charges added for their share.
        </p>
      ) : (
        (terms.adjustmentCents !== 0 || terms.giftCents > 0) && (
          <p className="mt-1 text-sm text-muted">
            Signed price {money(terms.priceCents)}
            {terms.adjustmentCents < 0
              ? `, less ${money(-terms.adjustmentCents)} in credits`
              : terms.adjustmentCents > 0
                ? `, plus ${money(terms.adjustmentCents)} in charges`
                : ''}
            {terms.giftCents > 0 && `, less ${money(terms.giftCents)} given as a gift`}.
          </p>
        )
      )}
    </div>
  )
}

export function GuestDetails(props: DetailsProps) {
  const { g, trip, full, onUpdate, onClose, onManageOpen, onForgetSender, onRemoveGuest, error } =
    props
  const { logButton, adjustButton, giftButton, giftConfirm, list, room, records } = useParts(props)
  const admin = useAdminView()
  // A trip that doesn't collect payments has no Transactions tab, only where the guest stands (issue #153).
  const pays = trip.collectsPayments
  const [tab, setTab] = useState<'payments' | 'spot'>(pays ? 'payments' : 'spot')
  // Addresses an organizer said are this guest's when matching a receipt from them (issue #12).
  const senders = trip.receipts.senders.filter((s) => s.guestId === g.id)
  const transactions =
    g.payments.filter(shown.payment).length + g.adjustments.filter(shown.adjustment).length
  const tabs = [
    {
      key: 'payments',
      label: `Transactions${transactions ? ` (${transactions})` : ''}`,
    },
    { key: 'spot', label: 'Trip Status & Room' },
  ] as const
  return (
    <Dialog title={`${g.firstName} ${g.lastName}`} onClose={onClose}>
      {/* How to reach them in a purple panel, then what's paid (owner's layout, 2026-10-26). */}
      <div className="-mt-2 mb-3 flex flex-col gap-2 rounded-xl bg-royal-pale px-4 py-3 text-ink">
        <h3 className="text-sm font-semibold">Contact info</h3>
        <dl className="flex flex-col gap-2 text-sm">
          <Contact label="Phone" value={g.phone} />
          <Contact label="Email" value={g.email} />
        </dl>
        {senders.length > 0 && (
          <div className="text-sm">
            <h4 className="font-semibold text-muted">Receipts also filed from</h4>
            <ul>
              {senders.map((s) => (
                <li key={s.id} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 break-all text-body">{s.address}</span>
                  {!admin && onForgetSender && (
                    <button
                      type="button"
                      onClick={() => void onForgetSender(g, s.id)}
                      className={outlined}
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="mb-3 font-semibold text-[#B42318]">
          {error}
        </p>
      )}
      {g.terms && g.status !== 'declined' && <PaidBar terms={g.terms} organizer={g.organizer} />}
      <div
        role="tablist"
        className={`mb-4 flex gap-1 rounded-xl bg-ground p-1 ${pays ? '' : 'hidden'}`}
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`min-h-[44px] flex-1 rounded-lg px-2 text-sm font-semibold ${
              tab === t.key ? 'bg-white text-royal shadow-card' : 'text-muted'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="flex flex-col gap-3">
        {tab === 'payments' && (
          <>
            {list}
            {(logButton || adjustButton || giftButton) && (
              <div className="flex flex-wrap gap-2">
                {logButton}
                {adjustButton}
                {giftButton}
              </div>
            )}
            {giftConfirm}
          </>
        )}
        {tab === 'spot' && (
          <div className="flex flex-col divide-y divide-rule">
            <section className="pb-4">
              <h3 className="mb-1.5 text-sm font-semibold text-muted">Trip status</h3>
              <Spot
                key={g.status}
                guest={g}
                full={full}
                payFirst={trip.joinMode !== 'accept_first' && pays}
                collectsPayments={pays}
                refundPolicy={trip.refundPolicy}
                methods={trip.paymentMethods}
                onUpdate={onUpdate}
                row
              />
            </section>
            {room && (
              <section className="py-4">
                <h3 className="mb-1.5 text-sm font-semibold text-muted">Room</h3>
                {room}
              </section>
            )}
            {/* Requests to guests (issue #18): the organizers' alone, so not on the admin's read-only view. */}
            {!admin && <GuestAnswers tripId={trip.id} guestId={g.id} />}
            <section className="pt-4">
              <h3 className="mb-1.5 text-sm font-semibold text-muted">Sign-up</h3>
              <dl className="mb-3 grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-muted">Joined</dt>
                  <dd className="font-semibold">{day(g.createdAt)}</dd>
                </div>
                {pays && (
                  <div>
                    <dt className="text-muted">Signed</dt>
                    <dd className="font-semibold">{g.signedAt ? day(g.signedAt) : 'Not yet'}</dd>
                  </div>
                )}
                {/* Who signed them up and pays for them, when it wasn't them (issue #11). */}
                <div className="col-span-2">
                  <dt className="text-muted">
                    {pays ? 'Sign-up and payments handled by' : 'Sign-up handled by'}
                  </dt>
                  <dd className="flex items-center justify-between gap-3 font-semibold">
                    {g.managedBy ? g.managedBy.name : `${g.firstName} themselves`}
                    {!admin && g.status !== 'declined' && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose()
                          onManageOpen(g)
                        }}
                        className={outlined}
                      >
                        Change
                      </button>
                    )}
                  </dd>
                </div>
              </dl>
              {records}
            </section>
            {/* Last on the tab: taking someone added by mistake off the trip (issue #131). An organizer going on the
                trip gives their spot back with Not going instead. */}
            {onRemoveGuest && !g.organizer && (
              <section className="pt-4">
                <h3 className="mb-1.5 text-sm font-semibold text-muted">Remove from trip</h3>
                <RemoveGuest
                  guest={g}
                  signs={pays}
                  gifted={trip.gifts.some((x) => x.guestId === g.id)}
                  onRemove={onRemoveGuest}
                />
              </section>
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}

/**
 * Removing a guest added by mistake (issue #131; owner's decisions, 2026-11-28) asks first, in a modal. Only while no
 * payment was ever recorded for them, because their payment log goes with them; otherwise the line says to turn them
 * down, before anyone presses anything.
 */
function RemoveGuest({
  guest: g,
  gifted,
  signs,
  onRemove,
}: {
  guest: Guest
  /** The trip has an agreement to sign (it collects payments). */
  signs: boolean
  /** They claimed a gift, which opens again for its link. */
  gifted: boolean
  onRemove: (guest: Guest) => Promise<boolean>
}) {
  const [asking, setAsking] = useState(false)
  if (g.payments.length > 0)
    return (
      <p className="text-sm text-body">
        {g.firstName} has payments recorded, so they can’t be removed. Turn them down instead.
      </p>
    )
  return (
    <>
      <p className="mb-2 text-sm text-body">For a sign-up made by mistake or a test.</p>
      <button type="button" onClick={() => setAsking(true)} className={outlined}>
        Remove from trip
      </button>
      {asking && (
        <ConfirmDialog
          title={`Remove ${g.firstName} from the trip?`}
          confirmLabel="Remove from trip"
          onConfirm={() => {
            setAsking(false)
            void onRemove(g)
          }}
          onCancel={() => setAsking(false)}
        >
          <p>They come off the trip completely. You can’t undo this.</p>
          <ul className="list-disc pl-5">
            <li>
              {signs
                ? 'Their sign-up, signed agreement and history are deleted.'
                : 'Their sign-up and history are deleted.'}
            </li>
            {gifted && <li>The gift they claimed opens again, so its link works.</li>}
            <li>We email {g.firstName} that they were removed.</li>
          </ul>
        </ConfirmDialog>
      )}
    </>
  )
}
