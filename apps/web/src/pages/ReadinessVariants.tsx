// REVIEW ONLY (issue #181): the three places the publish checklist could sit, behind ?readiness=a|b|c. Delete the
// options not picked, this file's switch and the parameter handling once Chow chooses.
import { ListChecks } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Readiness } from '../lib/readiness'
import { ReviewSwitch } from '../ReviewSwitch'
import { ReadinessDialog } from './Readiness'

export type ReadinessLayout = 'a' | 'b' | 'c'

export function useReadinessLayout(): ReadinessLayout {
  const [params] = useSearchParams()
  const v = params.get('readiness')
  return v === 'b' || v === 'c' ? v : 'a'
}

export function ReadinessSwitch() {
  return (
    <ReviewSwitch
      param="readiness"
      options={[
        { value: 'a', label: 'A: beside the steps' },
        { value: 'b', label: 'B: in the banner' },
        { value: 'c', label: 'C: counts on steps' },
      ]}
    />
  )
}

/** Option A: a small Readiness card under the steps menu on a computer; a one-line bar on a phone. */
export function ReadinessAside({ r, onStep }: { r: Readiness; onStep: (step: number) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <section className="hidden flex-col gap-3 rounded-2xl bg-white p-4 shadow-card md:flex">
        <h2 className="flex items-center gap-2 font-extrabold text-ink">
          <ListChecks className="h-5 w-5 text-royal" aria-hidden="true" />
          Readiness: {r.doneCount} of {r.needed.length} done
        </h2>
        <span className="h-2 overflow-hidden rounded-full bg-rule" aria-hidden="true">
          <span
            className="block h-full rounded-full bg-royal"
            style={{ width: `${Math.round((r.doneCount / r.needed.length) * 100)}%` }}
          />
        </span>
        {r.missing.length > 0 ? (
          <ul className="flex flex-col gap-1 text-sm">
            {r.missing.map((i) => (
              <li key={i.key}>
                <button
                  type="button"
                  onClick={() => onStep(i.step)}
                  className="flex min-h-[32px] w-full items-center gap-2 text-left font-semibold text-royal hover:underline"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#B42318]" aria-hidden="true" />
                  {i.label}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-body">Everything guests need is in.</p>
        )}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-royal px-4 text-sm font-semibold text-royal hover:bg-royal-pale"
        >
          See the full list
        </button>
      </section>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl bg-white px-4 py-2 text-left shadow-card md:hidden"
      >
        <span className="flex items-center gap-2 font-semibold text-ink">
          <ListChecks className="h-5 w-5 text-royal" aria-hidden="true" />
          Readiness: {r.doneCount} of {r.needed.length} done
        </span>
        <span className="text-sm font-semibold text-royal">See list</span>
      </button>
      {open && <ReadinessDialog r={r} onStep={onStep} onClose={() => setOpen(false)} />}
    </>
  )
}

/** Option B: the banner's "Not published" chip says how much is done and opens the list. */
export function ReadinessChip({ r, onStep }: { r: Readiness; onStep: (step: number) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-royal ring-1 ring-royal hover:bg-royal-pale"
      >
        <ListChecks className="h-4 w-4" aria-hidden="true" />
        Not published · {r.doneCount} of {r.needed.length} ready
      </button>
      {open && <ReadinessDialog r={r} onStep={onStep} onClose={() => setOpen(false)} />}
    </>
  )
}
