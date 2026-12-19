import { FeaturesTimeline } from '@/components/FeaturesTimeline'
import { MarketingHeader } from '@/components/MarketingHeader'
import { PlanCards } from '@/components/PlanCards'

// The public features page at /features (owner's ask, 2026-12-19): every feature, free and paid, grouped by the
// trip's four steps, then the plan cards.
export function FeaturesPage() {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <MarketingHeader />
      <FeaturesTimeline />
      <PlanCards boxed />
      <div className="h-16" />
    </div>
  )
}
