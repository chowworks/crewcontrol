import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AccountMenu } from '@/components/AccountMenu'
import { Logo } from '@/components/Logo'

/** A text link in the header; hidden on phones, where only Start a trip and the account menu fit. */
const NAV_TEXT =
  'hidden min-h-[44px] items-center whitespace-nowrap rounded-xl px-3 text-[15px] font-semibold text-ink hover:text-royal md:inline-flex'

/** The header of the public marketing pages (home, pricing and features): the owner's pick B, 2026-12-18. */
export function MarketingHeader() {
  return (
    <header className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-5 py-4">
      <Logo />
      <nav className="flex items-center gap-1 sm:gap-2">
        <Link to="/features" className={NAV_TEXT}>
          How it works
        </Link>
        <a href="/#sample-trips" className={NAV_TEXT}>
          Sample trips
        </a>
        <Link to="/pricing" className={NAV_TEXT}>
          Pricing
        </Link>
        <Link to="/faq" className={NAV_TEXT}>
          FAQ
        </Link>
        <Link
          to="/organize/new"
          className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-royal px-3 text-[15px] font-semibold text-white hover:bg-royal-dark sm:px-4"
        >
          Start a trip
          <ArrowRight className="hidden h-4 w-4 sm:block" aria-hidden="true" />
        </Link>
        <AccountMenu />
      </nav>
    </header>
  )
}
