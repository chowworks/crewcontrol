// The pictures of a gifted spot (issue #124): the wrapped box, birthday balloons and confetti. Drawn, so they stay sharp
// at any size, in the app's own colours. The unwrap motion is in index.css (`gift-lid-off`, `gift-reveal`) and stops for
// anyone who asked their phone for less motion.

/** A wrapped present: royal box and lid, a marigold ribbon and bow. `open` lifts the lid off. */
export function GiftBox({ className = '', open = false }: { className?: string; open?: boolean }) {
  return (
    <svg viewBox="0 0 180 160" className={className} aria-hidden="true">
      <rect x="12" y="62" width="156" height="94" rx="10" className="fill-royal-dark" />
      <rect x="78" y="62" width="24" height="94" className="fill-marigold" />
      <g className={open ? 'gift-lid-off' : ''}>
        <rect x="2" y="28" width="176" height="38" rx="10" className="fill-royal" />
        {/* A lighter lid, so it stands out on a royal page too. */}
        <rect x="2" y="28" width="176" height="38" rx="10" className="fill-white/25" />
        <rect x="78" y="28" width="24" height="38" className="fill-marigold" />
        <ellipse
          cx="68"
          cy="18"
          rx="22"
          ry="13"
          transform="rotate(-18 68 18)"
          className="fill-none stroke-marigold"
          strokeWidth="9"
        />
        <ellipse
          cx="112"
          cy="18"
          rx="22"
          ry="13"
          transform="rotate(18 112 18)"
          className="fill-none stroke-marigold"
          strokeWidth="9"
        />
        <rect x="81" y="16" width="18" height="18" rx="6" className="fill-marigold" />
      </g>
    </svg>
  )
}

const BALLOONS = [
  { left: '6%', top: 30, color: 'bg-avatar-pink' },
  { left: '16%', top: 90, color: 'bg-marigold' },
  { left: '80%', top: 40, color: 'bg-avatar-lavender' },
  { left: '90%', top: 110, color: 'bg-avatar-coral' },
  { left: '72%', top: 150, color: 'bg-marigold' },
]

/** Balloons floating at the sides, for a birthday. */
export function Balloons() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {BALLOONS.map((b, i) => (
        <span
          key={i}
          className={`gift-float absolute h-14 w-11 rounded-full ${b.color} after:absolute after:left-1/2 after:top-14 after:h-16 after:w-px after:bg-white/60`}
          style={{ left: b.left, top: b.top, animationDelay: `${i * 0.4}s` }}
        />
      ))}
    </div>
  )
}

const CONFETTI = [
  'bg-marigold',
  'bg-avatar-pink',
  'bg-avatar-lavender',
  'bg-white',
  'bg-avatar-coral',
]

/** Confetti over the reveal: the same pieces every time, so the page never jumps. */
export function Confetti() {
  let seed = 7
  const r = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  const pieces = Array.from({ length: 60 }, (_, i) => ({
    left: `${r() * 100}%`,
    top: `${r() * 60}%`,
    turn: r() * 360,
    delay: r() * 0.6,
    color: CONFETTI[i % CONFETTI.length],
  }))
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          className={`gift-confetti absolute h-3.5 w-2 rounded-sm opacity-90 ${p.color}`}
          style={{
            left: p.left,
            top: p.top,
            transform: `rotate(${p.turn}deg)`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
    </div>
  )
}
