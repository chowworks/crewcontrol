import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

// DESIGN EXPERIMENT, review only (CLAUDE.md "Design experiments"): header link options for the homepage, picked with
// ?nav=a|b|c on /. When the owner picks one, keep it in HomePage.tsx, delete this file, ReviewSwitch and the parameter.

export const NAV_OPTIONS = [
  { key: 'a', label: 'A' },
  { key: 'b', label: 'B' },
  { key: 'c', label: 'C' },
  { key: 'd', label: 'D' },
]

const TEXT =
  'hidden min-h-[44px] items-center whitespace-nowrap rounded-xl px-3 text-[15px] font-semibold text-ink hover:text-royal md:inline-flex'
const OUTLINE =
  'inline-flex min-h-[44px] items-center whitespace-nowrap rounded-xl border-2 border-royal px-3 text-[15px] font-semibold text-royal hover:bg-royal-pale sm:px-4'
const FILLED =
  'inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-royal px-3 text-[15px] font-semibold text-white hover:bg-royal-dark sm:px-4'

/** The links before the account menu, in the chosen option. */
export function HomeNavLinks({ option, signedIn }: { option: string; signedIn: boolean }) {
  const start = (label: string) => (
    <Link to="/organize/new" className={FILLED}>
      {label}
      <ArrowRight className="hidden h-4 w-4 sm:block" aria-hidden="true" />
    </Link>
  )
  const signIn = signedIn ? (
    <Link to="/organize" className={OUTLINE}>
      Your trips
    </Link>
  ) : (
    <Link to="/sign-in" className={OUTLINE}>
      Sign in
    </Link>
  )

  if (option === 'a')
    return (
      <>
        <Link to="/pricing" className={TEXT}>
          Pricing
        </Link>
        <Link to="/faq" className={TEXT}>
          FAQ
        </Link>
        <Link to="/contact" className={TEXT}>
          Contact us
        </Link>
        {signIn}
        {start('Start a trip')}
      </>
    )
  if (option === 'b')
    return (
      <>
        <a href="#how-it-works" className={TEXT}>
          How it works
        </a>
        <a href="#sample-trips" className={TEXT}>
          Sample trips
        </a>
        <Link to="/pricing" className={TEXT}>
          Pricing
        </Link>
        <Link to="/faq" className={TEXT}>
          FAQ
        </Link>
        {start('Start a trip')}
      </>
    )
  if (option === 'd')
    return (
      <>
        <a href="#how-it-works" className={TEXT}>
          How it works
        </a>
        <Link to="/pricing" className={TEXT}>
          Pricing
        </Link>
        <Link to="/faq" className={TEXT}>
          FAQ
        </Link>
        {!signedIn && (
          <Link to="/sign-in" className={OUTLINE}>
            Sign in
          </Link>
        )}
        {start('Start a trip')}
      </>
    )
  return (
    <>
      <Link to="/pricing" className={TEXT}>
        Pricing
      </Link>
      <Link to="/faq" className={TEXT}>
        FAQ
      </Link>
      {signIn}
      {start('Start free')}
    </>
  )
}
