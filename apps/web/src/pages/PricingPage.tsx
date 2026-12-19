import { ArrowRight, Check, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { MarketingHeader } from '@/components/MarketingHeader'
import { useSignedIn } from '@/lib/auth'
import { Beliefs, CutBill, TwoReceipts, ZeroTag } from '@/components/ValueSections'

// The public pricing page at /pricing (owner's ask, 2026-12-18). Prices for the paid extras aren't set yet, so the
// page names them without a price and offers early access.

// Each line is [the words in bold, the rest]: people skim the bold words (owner's ask, 2026-12-19).
const FREE: [string, string][] = [
  ['Your trip page:', ' photos, dates, price and the plan'],
  ['Guest list', ', with the trip agreement signed as they join'],
  ['Payment plans:', ' deposit, then installments'],
  ['Every balance', ', and who has paid'],
  ['Payment reminders', ' and late nudges'],
  ['Announcements', ' to the whole crew, by email too'],
  ['Trip Financials', ' and downloads'],
  ['A flyer and Instagram pictures', ' to share'],
]

const EXTRAS: [string, string][] = [
  ['Room planner:', ' drag your crew into beds'],
  ['Gift a spot:', ' cover a friend, surprise or not'],
  ['Trip add-ons:', ' excursions and upgrades with a price'],
  ['Trip Guest Questionnaire:', ' sizes, allergies, flights'],
  ['Organizer-only key dates:', ' your own deadlines'],
  ['Some payments paid a different way:', ' like the resort'],
  ['Home Screen badge:', ' a red count when something needs you'],
]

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
  const signedIn = useSignedIn()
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

      <section className="mx-auto max-w-[1120px] px-5 pt-16">
        <h2 className="text-4xl font-extrabold">Two ways to run your trip</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-5 rounded-[24px] bg-white p-7 shadow-card ring-2 ring-royal">
            <div className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-royal">
                <Check className="h-4 w-4" aria-hidden="true" />
                Free
              </span>
              <span className="font-display text-4xl font-extrabold leading-[1.5]">Standard</span>
              <span className="text-body">Everything you need to run a trip, start to finish.</span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {FREE.map((f) => (
                <li key={f[0]} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <strong>{f[0]}</strong>
                    {f[1]}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap items-baseline gap-x-2 border-t border-ink/10 pt-5">
              <span className="font-display text-4xl font-extrabold">Free</span>
              <span className="text-body">for every trip. No card needed.</span>
            </div>
            <Link
              to="/organize/new"
              className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-royal px-6 text-lg font-semibold text-white hover:bg-royal-dark"
            >
              {signedIn ? 'Start a trip' : 'Sign up and start a trip'}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex flex-col gap-5 rounded-[24px] bg-ink p-7 text-white">
            <div className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-marigold">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Paid extras
              </span>
              <span className="font-display text-4xl font-extrabold leading-[1.5]">Enhanced</span>
              <span className="text-white/75">
                Everything in Standard, plus the extras. Your crew still pays you directly.
              </span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {EXTRAS.map((f) => (
                <li key={f[0]} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-marigold text-ink">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span>
                    <strong>{f[0]}</strong>
                    <span className="text-white/75">{f[1]}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap items-baseline gap-x-2 border-t border-white/15 pt-5">
              <span className="font-display text-4xl font-extrabold">Coming soon</span>
              <span className="text-white/75">Price to be set.</span>
            </div>
            <Link
              to="/organize/features"
              className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-marigold px-6 text-lg font-semibold text-ink hover:brightness-95"
            >
              Ask for early access
            </Link>
          </div>
        </div>
        <Link
          to="/features"
          className="mx-auto mt-8 flex min-h-[44px] w-fit items-center gap-2 rounded-xl border-2 border-royal px-5 font-semibold text-royal hover:bg-royal-pale"
        >
          See every feature
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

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
