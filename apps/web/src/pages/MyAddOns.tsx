import type { JoinView, MyGuest, PublicAddOn, PublicTrip } from '@cc/types'
import { useState } from 'react'
import { AddOnsList } from '@/components/AddOnsList'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useToast } from '@/components/Toast'
import { ApiError, api } from '@/lib/api'
import { money } from '@/lib/format'

/**
 * A traveler who can add add-ons: signed, not turned down, not waiting on the waitlist, and not on a spot given as a
 * gift (no prices for them).
 */
const canAdd = (g: MyGuest) =>
  Boolean(g.agreement) &&
  g.status !== 'declined' &&
  !(g.status !== 'approved' && g.waitlistedAt && !g.offeredAt) &&
  !g.adjustments.some((a) => a.kind === 'gift' && !a.removedAt)

const hasIt = (g: MyGuest, id: string) =>
  g.adjustments.some((a) => a.addOnId === id && !a.removedAt)

/**
 * A signed-in guest's add-ons on their trip page (issue #14; owner's decision, 2026-12-18): the trip's list, each with
 * Add, which asks first and then puts it on their balance as a charge, with no new signature. Someone who signed up
 * travelers picks whose it is. Null when nobody they look after can add one (a gifted spot sees no prices).
 */
export function MyAddOns({
  trip,
  view,
  onChange,
}: {
  trip: PublicTrip
  view: JoinView
  onChange: (v: JoinView) => void
}) {
  const toast = useToast()
  const travelers = [view.me, ...view.managed].filter((g): g is MyGuest => g !== null && canAdd(g))
  const [adding, setAdding] = useState<PublicAddOn | null>(null)
  const [forId, setForId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (trip.addOns.length === 0 || travelers.length === 0) return null

  const nameOf = (g: MyGuest) => (g === view.me ? 'You' : g.firstName)
  const open = (a: PublicAddOn) => {
    setAdding(a)
    setError(null)
    setForId(travelers.find((g) => !hasIt(g, a.id))?.id ?? null)
  }
  const who = travelers.find((g) => g.id === forId) ?? null
  const add = async () => {
    if (!adding || !who || busy) return
    setBusy(true)
    setError(null)
    try {
      onChange(await api.pickAddOn(trip.slug, { guestId: who.id, addOnId: adding.id }))
      toast({
        text: `${adding.name} added: ${money(adding.priceCents)} on ${who === view.me ? 'your' : `${who.firstName}’s`} balance.`,
      })
      setAdding(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That didn’t go through. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <AddOnsList
        addOns={trip.addOns}
        has={(id) => travelers.every((g) => hasIt(g, id))}
        onAdd={open}
        footer={
          <p className="text-sm text-muted">
            An add-on goes on your balance, with your last payment. To take one off, ask{' '}
            {trip.organizerName}.
          </p>
        }
      />
      {adding && (
        <ConfirmDialog
          title={`Add ${adding.name}?`}
          confirmLabel={busy ? 'Adding…' : `Add for ${money(adding.priceCents)}`}
          disabled={busy || !who}
          onConfirm={add}
          onCancel={() => setAdding(null)}
        >
          <div className="flex flex-col gap-3">
            {error && (
              <p role="alert" className="font-semibold text-[#B42318]">
                {error}
              </p>
            )}
            {travelers.length > 1 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-semibold">Who is it for?</legend>
                {travelers.map((g) => (
                  <label
                    key={g.id}
                    className={`flex min-h-[44px] items-center gap-3 rounded-xl bg-ground px-4 ${hasIt(g, adding.id) ? 'opacity-60' : 'cursor-pointer'}`}
                  >
                    <input
                      type="radio"
                      name="add-on-for"
                      className="h-5 w-5 accent-royal"
                      disabled={hasIt(g, adding.id)}
                      checked={forId === g.id}
                      onChange={() => setForId(g.id)}
                    />
                    <span className="font-semibold text-ink">
                      {nameOf(g)}
                      {hasIt(g, adding.id) && (
                        <span className="font-normal text-muted"> · has it already</span>
                      )}
                    </span>
                  </label>
                ))}
              </fieldset>
            )}
            <p>
              {money(adding.priceCents)} goes on{' '}
              {!who || who === view.me ? 'your' : `${who.firstName}’s`} balance, with the last
              payment. You pay {trip.organizerName} for it the way you pay for the trip.
            </p>
            <p className="text-sm text-muted">To take it off later, ask {trip.organizerName}.</p>
          </div>
        </ConfirmDialog>
      )}
    </>
  )
}
