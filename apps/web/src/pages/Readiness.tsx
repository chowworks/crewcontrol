import { Check, ChevronRight, Circle, Eye, Rocket, Sparkles } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Readiness, ReadinessItem } from '../lib/readiness'
import { Dialog } from '../components/Dialog'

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

/**
 * The last thing on the editor's last step (issue #181, owner's ask 2026-12-18): a bold Publish panel. A draft shows
 * what our review found missing, each a link to its step, and Publish; a published trip shows it's live, and Unpublish.
 */
export function PublishPanel({
  r,
  published,
  busy,
  onPublish,
  onStep,
  live,
}: {
  r: Readiness
  published: boolean
  busy: boolean
  onPublish: (published: boolean) => void
  onStep: (step: number) => void
  /** On a published trip: the guest link and its Copy button. */
  live?: ReactNode
}) {
  const [review, setReview] = useState(false)
  const n = r.missing.length
  const lightButton =
    'inline-flex min-h-[44px] items-center justify-center rounded-xl border border-white px-4 font-semibold text-white hover:bg-white/10 disabled:opacity-60'
  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-gradient-to-br from-royal to-royal-dark p-6 text-white shadow-card sm:p-8">
      <h2 className="flex items-center gap-3 text-2xl font-extrabold">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15">
          <Sparkles className="h-6 w-6 text-marigold" aria-hidden="true" />
        </span>
        {published ? 'Your trip is live' : 'Ready to go live?'}
      </h2>
      {published ? (
        <>
          <p>Guests can open the trip page now. Share the link with your crew.</p>
          {live}
          <button
            type="button"
            onClick={() => onPublish(false)}
            disabled={busy}
            className={`${lightButton} self-start`}
          >
            Unpublish
          </button>
        </>
      ) : (
        <>
          <p className="text-lg">
            {n === 0
              ? 'Our review found nothing missing. Your crew will see everything they need.'
              : `Our review found ${n === 1 ? '1 thing' : `${n} things`} guests would notice:`}
          </p>
          {n > 0 && (
            <ul className="flex flex-col gap-2">
              {r.missing.map((i) => (
                <li key={i.key}>
                  <button
                    type="button"
                    onClick={() => onStep(i.step)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl bg-white/10 px-4 py-2 text-left font-semibold hover:bg-white/20"
                  >
                    <span>{i.todo}</span>
                    <ChevronRight className="h-5 w-5 shrink-0" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onPublish(true)}
              disabled={busy}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-marigold px-6 text-lg font-extrabold text-ink hover:brightness-95 disabled:opacity-60"
            >
              <Rocket className="h-5 w-5" aria-hidden="true" />
              {n === 0 ? 'Publish trip' : 'Publish anyway'}
            </button>
            <button type="button" onClick={() => setReview(true)} className={lightButton}>
              See the full review
            </button>
          </div>
          <p className="text-sm text-white/80">
            Guests can open the trip page as soon as it’s published. You can unpublish any time.
          </p>
        </>
      )}
      {review && <ReadinessDialog r={r} onStep={onStep} onClose={() => setReview(false)} />}
    </section>
  )
}
