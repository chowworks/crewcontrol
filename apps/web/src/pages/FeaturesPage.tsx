import { useSearchParams } from 'react-router-dom'
import { Layout1, Layout2, Layout3, ReviewSwitch } from '@/components/FeaturesOptions'
import { MarketingHeader } from '@/components/MarketingHeader'
import { PlanCards } from '@/components/PlanCards'

// The public features page at /features (owner's ask, 2026-12-19): every feature, free and paid, grouped by the
// trip's stages. A placeholder until the design is picked; the header, the pricing page and the homepage link here.
export function FeaturesPage() {
  const [q] = useSearchParams()
  const layout = q.get('layout') ?? ''
  const Layout = { '1': Layout1, '2': Layout2, '3': Layout3 }[layout]
  if (Layout)
    return (
      <div className="min-h-screen bg-ground text-ink">
        <MarketingHeader />
        <Layout />
        <PlanCards boxed />
        <div className="h-16" />
        <ReviewSwitch current={layout} />
      </div>
    )
  return (
    <div className="min-h-screen bg-ground text-ink">
      <MarketingHeader />
      <section className="mx-auto max-w-[1120px] px-5 py-16">
        <h1 className="text-4xl font-extrabold sm:text-5xl">How it works</h1>
        <p className="mt-3 text-lg text-body">Every feature, step by step. Coming soon.</p>
      </section>
    </div>
  )
}
