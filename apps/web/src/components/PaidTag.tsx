import { Sparkles } from 'lucide-react'

/**
 * Marks a paid feature beside its name, everywhere it shows, whether or not the trip has it (owner's pick,
 * 2026-11-30). A trip without it also shows a lock on the feature's button.
 */
export function PaidTag() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-marigold/25 px-2 py-0.5 text-xs font-semibold text-ink">
      <Sparkles className="h-3 w-3" aria-hidden="true" />
      Paid feature
    </span>
  )
}
