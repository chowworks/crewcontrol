import { MarketingHeader } from '@/components/MarketingHeader'
import { PlanCards } from '@/components/PlanCards'
import { Beliefs, CutBill, TwoReceipts, ZeroTag } from '@/components/ValueSections'

// The public pricing page at /pricing (owner's ask, 2026-12-18). Prices for the paid extras aren't set yet, so the
// page names them without a price and offers early access.

const QUESTIONS = [
  {
    q: 'Is the free version a trial?',
    a: 'No. You can run a whole trip, start to finish, without paying anything.',
  },
  {
    q: 'Do my guests pay Travel HQ anything?',
    a: 'No. They pay you directly, by Zelle, Cash App, Venmo or cash. We never see the money, so we never take a cut.',
  },
  {
    q: 'What will the extras cost?',
    a: "We're still setting prices. Ask for early access and we'll switch them on for you.",
  },
]

export function PricingPage() {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <MarketingHeader />

      <section className="mx-auto grid max-w-[1120px] items-center gap-10 px-5 pb-16 pt-8 md:grid-cols-[1.3fr_1fr] md:pt-14">
        <div>
          <h1 className="max-w-[44rem] text-[44px] font-extrabold leading-[1.02] tracking-tight sm:text-6xl">
            Free to organize your trip.
            <br />
            <span className="text-royal">Fees? Never.</span>
          </h1>
          <p className="mt-4 max-w-[40rem] text-lg text-body">
            Everything you need to run a group trip is free. Paid extras add the fun stuff. And your
            crew&apos;s money never passes through us, so there&apos;s nothing to take a cut of.
          </p>
        </div>
        <ZeroTag />
      </section>

      <Beliefs />
      <CutBill />

      <PlanCards featuresLink />

      <div className="h-16" />
      <TwoReceipts />

      <section className="mx-auto max-w-[1120px] px-5 py-16">
        <h2 className="text-4xl font-extrabold">Pricing questions</h2>
        <dl className="mt-6 grid gap-4 md:grid-cols-3">
          {QUESTIONS.map((f) => (
            <div key={f.q} className="rounded-2xl bg-white p-6 shadow-card">
              <dt className="text-lg font-extrabold">{f.q}</dt>
              <dd className="mt-2 text-body">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
