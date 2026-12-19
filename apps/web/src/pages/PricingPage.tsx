import { ArrowRight, Check, Plus, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AccountMenu } from '@/components/AccountMenu'
import { Logo } from '@/components/Logo'
import { Beliefs, FeeProof } from '@/components/ValueSections'

// The public pricing page at /pricing (owner's ask, 2026-12-18). Prices for the paid extras aren't set yet, so the
// page names them without a price and offers early access.

const FREE = [
  'Your trip page: photos, dates, price and the plan',
  'Sign-ups, with the trip agreement signed as they join',
  'Payment plans: deposit, then installments',
  'Every balance, and who has paid',
  'Payment reminders and late nudges',
  'Announcements to the whole crew, by email too',
  'Trip Financials and downloads',
  'A flyer and Instagram pictures to share',
]

const EXTRAS = [
  'Room planner',
  'Gift a spot',
  'Trip add-ons',
  'Trip Guest Questionnaire',
  'Organizer-only key dates',
  'Some payments paid a different way',
  'Home Screen badge',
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
  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-5 py-4">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-2">
          <Link
            to="/organize/new"
            className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-royal px-3 text-[15px] font-semibold text-white hover:bg-royal-dark sm:px-4"
          >
            <Plus className="hidden h-4 w-4 sm:block" aria-hidden="true" />
            Add trip
          </Link>
          <AccountMenu />
        </nav>
      </header>

      <section className="mx-auto max-w-[1120px] px-5 pb-16 pt-8 md:pt-14">
        <h1 className="max-w-[44rem] text-[44px] font-extrabold leading-[1.02] tracking-tight sm:text-6xl">
          Free to run your trip.
          <br />
          <span className="text-royal">Fees? Never.</span>
        </h1>
        <p className="mt-4 max-w-[40rem] text-lg text-body">
          Everything you need to run a group trip is free. Paid extras add the fun stuff. And your
          crew&apos;s money never passes through us, so there&apos;s nothing to take a cut of.
        </p>
      </section>

      <Beliefs />
      <FeeProof />

      <section className="mx-auto max-w-[1120px] px-5 pt-16">
        <h2 className="text-4xl font-extrabold">What you get</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-5 rounded-[24px] bg-white p-7 shadow-card ring-2 ring-royal">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-semibold uppercase tracking-wider text-muted">
                Free
              </span>
              <span className="font-display text-6xl font-extrabold">$0</span>
              <span className="text-body">Every trip, start to finish. No card needed.</span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {FREE.map((f) => (
                <li key={f} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {f}
                </li>
              ))}
            </ul>
            <Link
              to="/organize/new"
              className="mt-auto inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-royal px-6 text-lg font-semibold text-white hover:bg-royal-dark"
            >
              Start a trip
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>

          <div className="flex flex-col gap-5 rounded-[24px] bg-ink p-7 text-white">
            <div className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-marigold">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Paid extras
              </span>
              <span className="font-display text-4xl font-extrabold leading-[1.5]">
                Coming soon
              </span>
              <span className="text-white/75">
                Add them to any trip. Your crew still pays you directly.
              </span>
            </div>
            <ul className="flex flex-col gap-2.5">
              {EXTRAS.map((f) => (
                <li key={f} className="flex items-start gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-marigold text-ink">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  {f}
                </li>
              ))}
            </ul>
            <Link
              to="/organize/features"
              className="mt-auto inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-marigold px-6 text-lg font-semibold text-ink hover:brightness-95"
            >
              Ask for early access
            </Link>
          </div>
        </div>
      </section>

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
