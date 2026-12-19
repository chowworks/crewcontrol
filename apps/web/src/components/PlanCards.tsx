import { ArrowRight, Check, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSignedIn } from '@/lib/auth'

// "Two ways to run your trip": the Standard (free) and Enhanced (paid extras) cards with their sign-up buttons, on the
// pricing page and at the bottom of the features page (owner's ask, 2026-12-19).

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
  ['Mobile app shortcut:', ' a red count of your Actions'],
]

export function PlanCards({ featuresLink, boxed }: { featuresLink?: boolean; boxed?: boolean }) {
  const signedIn = useSignedIn()
  return (
    <section className="mx-auto max-w-[1120px] px-5 pt-16">
      <div className={boxed ? 'rounded-[32px] bg-royal-pale p-3 pt-6 sm:p-10' : ''}>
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
        {featuresLink && (
          <Link
            to="/features"
            className="mx-auto mt-8 flex min-h-[44px] w-fit items-center gap-2 rounded-xl border-2 border-royal px-5 font-semibold text-royal hover:bg-royal-pale"
          >
            See every feature
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </section>
  )
}
