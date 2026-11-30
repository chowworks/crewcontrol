import { Crown, Sparkles } from 'lucide-react'

// REVIEW ONLY (design experiment ?paid=a|b, 2026-11-30): how a paid feature is marked. ?locked=1 shows Requested
// Guest Info as a trip without the feature sees it.
const reviewParam = (name: string) => new URLSearchParams(window.location.search).get(name)
export const reviewLocked = () => reviewParam('locked') === '1'

/** The paid-feature tag beside a feature's name, in the look under review (nothing without ?paid=). */
export function PaidTag() {
  const look = reviewParam('paid')
  if (look === 'a')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-marigold/25 px-2 py-0.5 text-xs font-semibold text-ink">
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        Paid feature
      </span>
    )
  if (look === 'b')
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-royal px-2 py-0.5 text-xs font-semibold text-royal">
        <Crown className="h-3 w-3" aria-hidden="true" />
        Paid
      </span>
    )
  return null
}
