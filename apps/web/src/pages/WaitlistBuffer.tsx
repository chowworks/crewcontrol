import type { OrganizerTrip } from '@cc/types'
import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Dialog } from '@/components/Dialog'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'

// A trip's own waitlist buffer (issue #141; owner's decisions, 2026-12-01): an advanced setting in Trip Control's
// Danger zone, owners only, never in the editor. It replaces System Settings' buffer for this trip; the database
// decides who joins the waitlist with it (trip_waitlisting).

const outlined =
  'inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale'
const filled =
  'inline-flex min-h-[44px] items-center justify-center rounded-xl bg-royal px-5 font-semibold text-white hover:bg-royal-dark disabled:opacity-50'
const input =
  'min-h-[44px] w-32 rounded-[10px] border border-[#5B6B80] bg-white px-3.5 text-base text-ink focus:outline-none focus:ring-2 focus:ring-royal'

/** How many people can pay with 10 spots left at this buffer, as the database counts it. */
const withTen = (percent: number) => 10 + Math.ceil((10 * percent) / 100)

/** The Danger zone's row: what the trip uses now, and Change. */
export function WaitlistBufferRow({
  trip,
  onTrip,
}: {
  trip: OrganizerTrip
  onTrip: (trip: OrganizerTrip) => void
}) {
  const [open, setOpen] = useState(false)
  const own = trip.options.waitlistBufferPercent
  return (
    <div className="flex flex-col gap-3 border-t border-rule pt-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold">Waitlist buffer</p>
        <p className="text-body">
          {trip.joinMode === 'accept_first'
            ? 'Only applies when guests pay before they’re accepted.'
            : own === null
              ? `${trip.defaultWaitlistBufferPercent}%, the Travel HQ default. How many extra guests can still pay once the open spots have someone paying.`
              : `${own}%, set for this trip. How many extra guests can still pay once the open spots have someone paying.`}
        </p>
      </div>
      <button type="button" onClick={() => setOpen(true)} className={`${outlined} shrink-0`}>
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        Change
      </button>
      {open && <WaitlistBufferDialog trip={trip} onTrip={onTrip} onClose={() => setOpen(false)} />}
    </div>
  )
}

function WaitlistBufferDialog({
  trip,
  onTrip,
  onClose,
}: {
  trip: OrganizerTrip
  onTrip: (trip: OrganizerTrip) => void
  onClose: () => void
}) {
  const toast = useToast()
  const saved = trip.options.waitlistBufferPercent
  const fallback = trip.defaultWaitlistBufferPercent
  const [own, setOwn] = useState(saved !== null)
  const [typed, setTyped] = useState(String(saved ?? fallback))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const value = Number(typed)
  const problem =
    own && (!/^\d{1,3}$/.test(typed.trim()) || value > 100)
      ? 'Type a whole number from 0 to 100.'
      : null
  const percent = own ? value : fallback
  const next = own ? value : null
  const unchanged = next === saved

  async function save() {
    setBusy(true)
    setError(null)
    try {
      onTrip(await api.setWaitlistBuffer(trip.id, next))
      toast({
        text:
          next === null
            ? `Waitlist buffer back to the Travel HQ default (${fallback}%).`
            : `Waitlist buffer set to ${next}% for this trip.`,
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The waitlist buffer was not saved.')
      setBusy(false)
    }
  }

  return (
    <Dialog title="Waitlist buffer" onClose={onClose}>
      <div className="flex flex-col gap-4 text-body">
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <p className="rounded-xl bg-royal-pale px-4 py-3 text-ink">
          {trip.joinMode === 'accept_first'
            ? 'This trip has guests pay after you accept them, so nobody pays for a spot that’s gone and the buffer does nothing. It applies if guests pay first.'
            : 'Once the guests who can pay fill the open spots, new guests join the waitlist. The buffer lets a few more see how to pay first, in case someone doesn’t pay. If the trip fills, you refund the extras.'}
        </p>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 font-semibold text-ink">This trip uses</legend>
          {[
            { value: false, label: `The Travel HQ default (${fallback}%)` },
            { value: true, label: 'Its own buffer' },
          ].map((o) => (
            <label
              key={o.label}
              className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border-2 px-3.5 ${
                own === o.value ? 'border-royal bg-royal-pale' : 'border-rule'
              }`}
            >
              <input
                type="radio"
                name="waitlistBuffer"
                checked={own === o.value}
                onChange={() => setOwn(o.value)}
                className="h-4 w-4 accent-royal"
              />
              <span className="font-semibold text-ink">{o.label}</span>
            </label>
          ))}
        </fieldset>
        {own && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="trip-buffer" className="text-sm font-semibold text-ink">
              Buffer (%)
            </label>
            <input
              id="trip-buffer"
              className={input}
              inputMode="numeric"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              aria-invalid={Boolean(problem)}
              aria-describedby="trip-buffer-note"
            />
            {problem && <span className="text-sm font-semibold text-[#B42318]">{problem}</span>}
          </div>
        )}
        {!problem && (
          <ul id="trip-buffer-note" className="list-disc pl-5">
            <li>
              With 10 spots left and {percent}%, {withTen(percent)} people can see how to pay.
            </li>
            {percent === 0 && (
              <li>
                Nobody can pay for a spot that’s gone. Anyone who signs and doesn’t pay holds a spot
                until you turn them down.
              </li>
            )}
          </ul>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={save}
            disabled={busy || Boolean(problem) || unchanged}
            className={filled}
          >
            {busy ? 'Saving…' : 'Save'}
          </button>
          <button type="button" onClick={onClose} className={outlined}>
            Cancel
          </button>
        </div>
      </div>
    </Dialog>
  )
}
