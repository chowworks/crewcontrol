// REVIEW ONLY: a pill at the bottom left that flips between a design experiment's options (CLAUDE.md "Design
// experiments"). Never leave it in a finished screen.
export function ReviewSwitch({
  param,
  options,
}: {
  param: string
  options: { value: string; label: string }[]
}) {
  const params = new URLSearchParams(window.location.search)
  const current = params.get(param)
  const href = (value: string) => {
    const next = new URLSearchParams(window.location.search)
    next.set(param, value)
    return `${window.location.pathname}?${next.toString()}`
  }
  return (
    <nav className="fixed bottom-4 left-4 z-50 flex gap-1 rounded-full bg-ink p-1 text-sm font-semibold text-white shadow-card">
      {options.map((o) => (
        <a
          key={o.value}
          href={href(o.value)}
          className={`rounded-full px-3 py-1.5 ${current === o.value ? 'bg-marigold text-ink' : ''}`}
        >
          {o.label}
        </a>
      ))}
    </nav>
  )
}
