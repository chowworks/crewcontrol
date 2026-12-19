// Trip Control's Actions rows for late payments (issue #170): a guest still owing after a due date, with Nudge (an
// email to them now) and Details. Nobody is dropped for paying late: the organizer decides.
import { mayEmailLate, type LatePayment } from '@cc/types'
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

/**
 * "Late: $250 for payment 1 of 2, due Dec 15." In Actions and in Manage Guests; in Manage Guests, for the 24 hours after
 * a late payment email, also when it went and when they're back in Actions.
 */
export function LateLine({ late, emailedAt }: { late: LatePayment; emailedAt?: string }) {
  const now = new Date()
  const last = emailedAt ? new Date(emailedAt) : null
  const recent = last !== null && !mayEmailLate(last, now)
  return (
    <>
      <div className="text-sm text-body">
        <span className="font-semibold text-[#B42318]">Late:</span> {money(late.owedCents)}
        {late.count > 1 ? ` for payment ${late.n} of ${late.count}` : ''}, due{' '}
        {shortDate(late.dueOn)}.
      </div>
      {recent && last && (
        <div className="text-sm text-muted">
          Emailed {at(last, now)}. Back in Actions after{' '}
          {at(new Date(last.getTime() + DAY_MS), now)}.
        </div>
      )}
    </>
  )
}

/**
 * One late guest in Actions: who, what was due when, Nudge and Details. A guest gets at most one late payment email
 * every 24 hours, Nudge or scheduled, and isn't in Actions for those 24 hours (lateActions). `onError` puts what went
 * wrong at the top of Actions.
 */
export function LatePaymentRow({
  tripId,
  late,
  onNudged,
  onDetails,
  onError,
}: {
  tripId: string
  late: LatePayment
  /** The nudge went: the row leaves Actions. */
  onNudged: (at: string) => void
  onDetails: () => void
  onError: (message: string | null) => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const { guest: g } = late
  async function nudge() {
    onError(null)
    setBusy(true)
    try {
      await api.nudgeGuest(tripId, g.id)
      toast({ text: `Nudge sent to ${g.firstName}. They're off Actions for 24 hours.` })
      onNudged(new Date().toISOString())
    } catch (err) {
      onError(err instanceof Error ? err.message : 'The nudge didn’t send. Try again.')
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
      </div>
      <div className="ml-auto flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void nudge()} className={filled}>
          Nudge
        </button>
        <button type="button" onClick={onDetails} className={outlined}>
          Details
        </button>
      </div>
    </li>
  )
}
