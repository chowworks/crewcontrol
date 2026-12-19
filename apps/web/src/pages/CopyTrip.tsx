import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dialog } from '@/components/Dialog'
import { useToast } from '@/components/Toast'
import { api, type ListedTrip } from '@/lib/api'
import { dateRange } from '@/lib/format'

const DAY = 86_400_000
const at = (d: string) => Date.parse(`${d}T00:00:00Z`)
const shift = (d: string, days: number) => new Date(at(d) + days * DAY).toISOString().slice(0, 10)

/** The same day next year (February 29 becomes March 1), the start a copy suggests. */
function nextYear(d: string): string {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(Date.UTC(y + 1, m - 1, day)).toISOString().slice(0, 10)
}

const field =
  'min-h-[48px] rounded-xl border border-rule bg-white px-4 text-[16px] font-normal text-ink focus:border-royal focus:outline-none focus:ring-2 focus:ring-royal/30'

/**
 * Copy a trip as a new draft (issue #177), from Your trips: a name and a new start date, and every other date moves by
 * the same number of days. Opens the copy in the editor.
 */
export function CopyTripDialog({ trip, onClose }: { trip: ListedTrip; onClose: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [name, setName] = useState(`${trip.name} (copy)`.slice(0, 80))
  const [startDate, setStartDate] = useState(nextYear(trip.startDate))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const problems = {
    name: name.trim() ? null : 'Give the copy a name.',
    startDate: /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? null : 'Pick the copy’s start date.',
  }
  const days = problems.startDate ? null : Math.round((at(startDate) - at(trip.startDate)) / DAY)

  async function copy(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (problems.name || problems.startDate || busy) return
    setBusy(true)
    setError(null)
    try {
      const made = await api.copyTrip(trip.id, { name: name.trim(), startDate })
      toast({ text: `Copied ${trip.name}. It’s a draft until you publish it.` })
      navigate(`/organize/${made.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The trip wasn’t copied. Try again.')
      setBusy(false)
    }
  }

  const fieldError = (problem: string | null) =>
    tried && problem && <span className="font-semibold text-[#B42318]">{problem}</span>

  return (
    <Dialog title={`Copy ${trip.name}`} onClose={onClose}>
      <form onSubmit={copy} noValidate className="flex flex-col gap-4">
        {error && (
          <p role="alert" className="font-semibold text-[#B42318]">
            {error}
          </p>
        )}
        <div className="rounded-xl bg-royal-pale px-4 py-3">
          <p className="font-semibold">You get a draft with this trip’s setup.</p>
          <ul className="mt-1 list-disc pl-5 text-body">
            <li>Copied: the trip page, rooms, price, payment plan and ways to pay.</li>
            <li>Not copied: guests, payments, signatures, announcements or co-organizers.</li>
          </ul>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Name of the copy
          <input
            className={field}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            autoComplete="off"
            aria-invalid={Boolean(tried && problems.name)}
          />
          {fieldError(problems.name)}
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          New start date
          <input
            className={field}
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-invalid={Boolean(tried && problems.startDate)}
          />
          {fieldError(problems.startDate)}
          {days !== null && (
            <span className="font-normal text-muted">
              The copy runs {dateRange(startDate, shift(trip.endDate, days))}. Key dates and payment
              due dates move with it.
            </span>
          )}
        </label>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[52px] items-center justify-center rounded-xl bg-royal px-6 text-[17px] font-semibold text-white hover:bg-royal-dark disabled:opacity-60"
        >
          {busy ? 'Copying…' : 'Copy trip'}
        </button>
      </form>
    </Dialog>
  )
}
