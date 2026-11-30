import { Lock, Sparkles } from 'lucide-react'

/**
 * Marks a paid feature beside its name, everywhere it shows, whether or not the trip has it, so everyone knows which
 * features are paid (owner's picks, 2026-11-30). When the trip doesn't have it the tag says so with a lock, and the
 * feature's button shows a lock too.
 */
export function PaidTag({ locked = false }: { locked?: boolean }) {
  const Icon = locked ? Lock : Sparkles
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-marigold/25 px-2 py-0.5 text-xs font-semibold text-ink">
      <Icon className="h-3 w-3" aria-hidden="true" />
      {locked ? 'Paid feature · Locked' : 'Paid feature'}
    </span>
  )
}
