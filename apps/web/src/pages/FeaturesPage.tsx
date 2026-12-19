import { useSearchParams } from 'react-router-dom'
import { Layout1, Layout2, Layout3, ReviewSwitch } from '@/components/FeaturesOptions'
import { MarketingHeader } from '@/components/MarketingHeader'
import { PlanCards } from '@/components/PlanCards'

// The public features page at /features (owner's ask, 2026-12-19): every feature, free and paid, grouped by the
// trip's stages. Layout 3 is the default (owner's pick, 2026-12-19); ?layout=1|2|3 still flips between the options
// with the review pill, shown always (owner's call) until the owner decides, then the others, the pill and the parameter go.
export function FeaturesPage() {
  const [q] = useSearchParams()
  const layout = q.get('layout') ?? ''
  const Layout = { '1': Layout1, '2': Layout2, '3': Layout3 }[layout] ?? Layout3
  return (
    <div className="min-h-screen bg-ground text-ink">
      <MarketingHeader />
      <Layout />
      <PlanCards boxed />
      <div className="h-16" />
      <ReviewSwitch current={layout || '3'} />
    </div>
  )
}
