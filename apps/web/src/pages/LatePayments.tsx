// Trip Control's Actions rows for late payments (issue #170): a guest still owing after a due date, with Nudge (an
// email to them now) and Details. Nobody is dropped for paying late: the organizer decides.
import type { LatePayment } from '@cc/types'
import { useState } from 'react'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import { money, shortDate } from '@/lib/format'

const filled =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg bg-royal px-3 text-sm font-semibold text-white hover:bg-royal-dark disabled:opacity-60'
const outlined =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale'

const DAY_MS = 24 * 60 * 60 * 1000

/** "2:10 PM today", "8:05 PM yesterday", "2:10 PM tomorrow", in the organizer's own time. */
function at(when: Date, now: Date): string {
  const time = when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const days = Math.round(
    (new Date(when).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / DAY_MS
  )
  return `${time} ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
}

/** "Late: $250 for payment 1 of 2, due Dec 15." In Actions and in Manage Guests. */
export function LateLine({ late }: { late: LatePayment }) {
  return (
    <div className="text-sm text-body">
      <span className="font-semibold text-[#B42318]">Late:</span> {money(late.owedCents)}
      {late.count > 1 ? ` for payment ${late.n} of ${late.count}` : ''}, due {shortDate(late.dueOn)}
      .
    </div>
  )
}

/**
 * One late guest: who, what was due when, Nudge and Details. A guest gets at most one late payment email every 24
 * hours, Nudge or scheduled, so after one Nudge waits and says until when. `onError` puts what went wrong at the top of
 * Actions.
 */
export function LatePaymentRow({
  tripId,
  late,
  nudgedAt,
  onNudged,
  onDetails,
  onError,
}: {
  tripId: string
  late: LatePayment
  /** When they last got a late payment email, if in the last 24 hours. */
  nudgedAt?: string
  onNudged: (at: string) => void
  onDetails: () => void
  onError: (message: string | null) => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const { guest: g } = late
  const now = new Date()
  const last = nudgedAt ? new Date(nudgedAt) : null
  const waiting = last !== null && now.getTime() - last.getTime() < DAY_MS
  async function nudge() {
    onError(null)
    setBusy(true)
    try {
      await api.nudgeGuest(tripId, g.id)
      onNudged(new Date().toISOString())
      toast({ text: `Nudge sent to ${g.firstName}.` })
    } catch (err) {
      onError(err instanceof Error ? err.message : 'The nudge didn’t send. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule py-3 first:border-t-0">
      <div className="min-w-0 flex-[1_1_200px]">
        <div className="font-semibold">
          {g.firstName} {g.lastName}
        </div>
        <LateLine late={late} />
        {waiting && last && (
          <div className="text-sm text-muted">
            Emailed {at(last, now)}. Nudge again after {at(new Date(last.getTime() + DAY_MS), now)}.
          </div>
        )}
      </div>
      <div className="ml-auto flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || waiting}
          onClick={() => void nudge()}
          className={filled}
        >
          {waiting ? 'Nudged' : 'Nudge'}
        </button>
        <button type="button" onClick={onDetails} className={outlined}>
          Details
        </button>
      </div>
    </li>
  )
}
