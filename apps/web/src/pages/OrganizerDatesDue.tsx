// Trip Control's Actions rows for key dates only organizers see (issue #117; owner's ask, 2026-12-16): each one from
// the day its reminder goes out (a week before with none) until an organizer marks it done, with Mark done.
import { organizerDatesDue, type OrganizerTrip, type TripKeyDate } from '@cc/types'
import { CalendarCheck } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { shortDate } from '@/lib/format'
import { today } from '@/lib/payments'
import { IconCircle } from './TripGuests'

const filled =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg bg-royal px-4 text-sm font-semibold text-white hover:bg-royal-dark disabled:opacity-60'
const outlined =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale'

/**
 * The rows, for Actions. `onTrip` takes the trip as it is after a change, so the count follows; `onError` puts what
 * went wrong on Trip Control's line (null clears it).
 */
export function useOrganizerDateRows(
  trip: OrganizerTrip | null,
  onTrip: (trip: OrganizerTrip) => void,
  setError: (message: string | null) => void
): { actionRows: ReactNode[] } {
  const toast = useToast()
  if (!trip) return { actionRows: [] }
  const tripId = trip.id

  async function change(k: TripKeyDate, done: boolean): Promise<boolean> {
    setError(null)
    try {
      onTrip(await api.setKeyDateDone(tripId, k.date, k.label, done))
      // The red count in the account menu drops a date just marked done.
      window.dispatchEvent(new Event('cc:actions-changed'))
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That didn’t save. Try again.')
      return false
    }
  }

  async function markDone(k: TripKeyDate) {
    if (!(await change(k, true))) return
    toast({
      text: `${k.label} marked done.`,
      action: { label: 'Undo', onClick: () => void change(k, false) },
    })
  }

  const now = today()
  const actionRows = organizerDatesDue(trip).map((k) => {
    const late = k.date < now
    return (
      <li
        key={`organizer-date-${k.date}-${k.label}`}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule py-3 first:border-t-0"
      >
        <div className="flex min-w-0 flex-[1_1_240px] items-start gap-3">
          <IconCircle icon={CalendarCheck} />
          <div className="min-w-0">
            <div className="font-semibold [overflow-wrap:anywhere]">
              {k.label}
              <span className="font-normal text-muted"> · Only organizers</span>
            </div>
            <div className="text-sm text-body">
              <span className={late ? 'font-semibold text-[#B42318]' : undefined}>
                {late
                  ? `Overdue, was ${shortDate(k.date)}`
                  : k.date === now
                    ? 'Today'
                    : shortDate(k.date)}
              </span>
              . Guests don’t see this one.
            </div>
          </div>
        </div>
        <div className="ml-auto flex gap-2">
          <button type="button" className={filled} onClick={() => void markDone(k)}>
            Mark done
          </button>
          <Link to={`/organize/${tripId}`} className={outlined}>
            Details
          </Link>
        </div>
      </li>
    )
  })
  return { actionRows }
}
