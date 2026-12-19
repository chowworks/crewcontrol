import { Check, ChevronRight, Circle, Eye, Rocket } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Readiness, ReadinessItem } from '../lib/readiness'
import { Dialog } from '../components/Dialog'
import { IconCircle } from './TripGuests'

/** The publish checklist's rows (issue #181): what's done, what's missing, and what's worth a second look. */
export function ReadinessList({
  r,
  onStep,
  stepHref,
}: {
  r: Readiness
  /** In the editor: go to the step that fixes an item. */
  onStep?: (step: number) => void
  /** On Trip Control: a link to that step in the editor. */
  stepHref?: (step: number) => string
}) {
  const row = (item: ReadinessItem, second: boolean) => {
    const inner = (
      <>
        <span
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
            second
              ? 'bg-royal-pale text-royal'
              : item.done
                ? 'bg-royal text-white'
                : 'border-2 border-rule text-transparent'
          }`}
          aria-hidden="true"
        >
          {second ? (
            <Eye className="h-4 w-4" />
          ) : item.done ? (
            <Check className="h-4 w-4" />
          ) : (
            <Circle className="h-3 w-3" />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold text-ink">
            {item.label}
            {!second && !item.done && <span className="sr-only"> (missing)</span>}
          </span>
          <span className={`text-sm ${!item.done && !second ? 'text-ink' : 'text-muted'}`}>
            {item.line}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-royal" aria-hidden="true" />
      </>
    )
    const cls =
      'flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-ground'
    return (
      <li key={item.key}>
        {stepHref ? (
          <Link to={stepHref(item.step)} className={cls}>
            {inner}
          </Link>
        ) : (
          <button type="button" onClick={() => onStep?.(item.step)} className={cls}>
            {inner}
          </button>
        )}
      </li>
    )
  }
  const pct = Math.round((r.doneCount / r.needed.length) * 100)
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-semibold text-ink">
          {r.doneCount} of {r.needed.length} done
        </p>
        <span className="h-2 overflow-hidden rounded-full bg-rule" aria-hidden="true">
          <span className="block h-full rounded-full bg-royal" style={{ width: `${pct}%` }} />
        </span>
      </div>
      <ul className="-mx-2 flex flex-col">{r.needed.map((i) => row(i, false))}</ul>
      <p className="text-sm font-semibold text-muted">Worth a second look</p>
      <ul className="-mx-2 flex flex-col">{r.check.map((i) => row(i, true))}</ul>
    </div>
  )
}

/** The checklist in its own card, headed "Ready to publish?". */
export function ReadinessCard({ r, onStep }: { r: Readiness; onStep: (step: number) => void }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-card sm:p-6">
      <h2 className="flex items-center gap-3 text-xl font-extrabold">
        <IconCircle icon={Rocket} />
        Ready to publish?
      </h2>
      {r.missing.length === 0 && (
        <p className="text-body">Everything guests need is in. Publish when you’re ready.</p>
      )}
      <ReadinessList r={r} onStep={onStep} />
    </section>
  )
}

/** The checklist in a dialog, opened from a count. */
export function ReadinessDialog({
  r,
  onStep,
  stepHref,
  onClose,
}: {
  r: Readiness
  onStep?: (step: number) => void
  stepHref?: (step: number) => string
  onClose: () => void
}) {
  return (
    <Dialog title="Ready to publish?" onClose={onClose}>
      <ReadinessList
        r={r}
        stepHref={stepHref}
        onStep={
          onStep &&
          ((s) => {
            onClose()
            onStep(s)
          })
        }
      />
    </Dialog>
  )
}

/** "cover photo, payment plan and ways to pay": the missing items, in a sentence. */
export function missingInWords(r: Readiness): string {
  const names = r.missing.map((i) => i.label.toLowerCase())
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const filled =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg bg-royal px-3 text-sm font-semibold text-white hover:bg-royal-dark'
const outlined =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-royal px-3 text-sm font-semibold text-royal hover:bg-royal-pale'

/**
 * Trip Control's Actions row for a trip that isn't published yet (issue #181): what's still missing, a filled button
 * to the first step that fixes it (or to Publishing once nothing is), and Details with the whole list.
 */
export function ReadinessActionRow({ tripId, r }: { tripId: string; r: Readiness }) {
  const [open, setOpen] = useState(false)
  const href = (step: number) => `/organize/${tripId}${step === 1 ? '' : `?step=${step}`}`
  const first = r.missing[0]
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule py-3 first:border-t-0">
      <div className="min-w-0 flex-[1_1_200px]">
        <div className="font-semibold">Not published yet</div>
        <div className="text-sm text-body">
          {first
            ? `Guests can’t see the trip yet. Still missing: ${missingInWords(r)}.`
            : 'Everything guests need is in. Publish it when you’re ready.'}
        </div>
      </div>
      <div className="ml-auto flex gap-2">
        <Link to={href(first ? first.step : 6)} className={filled}>
          {first ? 'Finish setup' : 'Publish'}
        </Link>
        <button type="button" onClick={() => setOpen(true)} className={outlined}>
          Details
        </button>
      </div>
      {open && <ReadinessDialog r={r} stepHref={href} onClose={() => setOpen(false)} />}
    </li>
  )
}
