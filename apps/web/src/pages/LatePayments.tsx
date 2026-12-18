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

/** One late guest: who, what was due when, Nudge and Details. `onError` puts what went wrong at the top of Actions. */
export function LatePaymentRow({
  tripId,
  late,
  onDetails,
  onError,
}: {
  tripId: string
  late: LatePayment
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
        <div className="text-sm text-body">
          <span className="font-semibold text-[#B42318]">Late:</span> {money(late.owedCents)}
          {late.count > 1 ? ` for payment ${late.n} of ${late.count}` : ''}, due{' '}
          {shortDate(late.dueOn)}.
        </div>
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
