import { Link, useLocation } from 'react-router-dom'

/**
 * REVIEW ONLY (CLAUDE.md "Design experiments"): a pill at the bottom left linking to each option of one experiment,
 * keeping the page's other parameters. Never leave it in a finished screen.
 */
export function ReviewSwitch({
  param,
  options,
}: {
  param: string
  options: { value: string; label: string }[]
}) {
  const { pathname, search } = useLocation()
  const current = new URLSearchParams(search).get(param) ?? options[0].value
  const href = (v: string) => {
    const p = new URLSearchParams(search)
    p.set(param, v)
    return `${pathname}?${p.toString()}`
  }
  return (
    <nav
      aria-label="Review options"
      className="fixed bottom-4 left-4 z-50 flex gap-1 rounded-full bg-ink p-1 text-sm font-semibold shadow-card"
    >
      {options.map((o) => (
        <Link
          key={o.value}
          to={href(o.value)}
          className={`rounded-full px-3 py-1.5 ${o.value === current ? 'bg-marigold text-ink' : 'text-white'}`}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  )
}
