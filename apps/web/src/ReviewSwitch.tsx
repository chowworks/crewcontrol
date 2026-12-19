import { Link, useLocation } from 'react-router-dom'

// Review only (CLAUDE.md "Design experiments"): a pill at the bottom left that flips one query parameter between
// design options on the real page. Delete it, with the options it switches, once the owner picks one.
export function ReviewSwitch({
  param,
  options,
}: {
  param: string
  options: { key: string; label: string }[]
}) {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const current = params.get(param) ?? ''

  function hrefFor(key: string) {
    const next = new URLSearchParams(location.search)
    if (key) next.set(param, key)
    else next.delete(param)
    const q = next.toString()
    return `${location.pathname}${q ? `?${q}` : ''}${location.hash}`
  }

  return (
    <nav
      aria-label="Design options"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-1 rounded-full bg-ink/90 p-1 text-sm font-semibold text-white shadow-lg"
    >
      {[{ key: '', label: 'Now' }, ...options].map((o) => (
        <Link
          key={o.key}
          to={hrefFor(o.key)}
          replace
          className={`grid min-h-[36px] min-w-[36px] place-items-center rounded-full px-3 ${
            current === o.key ? 'bg-marigold text-ink' : 'hover:bg-white/15'
          }`}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  )
}
