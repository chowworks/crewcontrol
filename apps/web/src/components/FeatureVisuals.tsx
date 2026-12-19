import { BedDouble, Check, Mail, MapPin, PartyPopper, Sun, Utensils, Waves } from 'lucide-react'
import { useEffect, useState } from 'react'

// The two animated pictures on the features page (owner's ask, 2026-12-19): a trip page that builds itself, and the
// bookkeeping that happens when a payment lands. Fictional people and numbers only.

const COVER =
  'https://images.unsplash.com/photo-1654482278660-14a8cfd5589d?auto=format&fit=crop&w=800&q=70'

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Counts 0..steps-1, holds, then starts over; with reduced motion it stays on the last step. */
function useLoop(steps: number, every = 650, hold = 2600) {
  const [t, setT] = useState(() => (reduced() ? steps - 1 : 0))
  useEffect(() => {
    if (reduced()) return
    const id = setTimeout(
      () => setT((x) => (x >= steps - 1 ? 0 : x + 1)),
      t >= steps - 1 ? hold : every
    )
    return () => clearTimeout(id)
  }, [t, steps, every, hold])
  return t
}

const show = (on: boolean) =>
  `transition-all duration-500 ease-out ${on ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'}`

const HIGHLIGHTS = [
  { icon: Waves, label: 'Private pool' },
  { icon: Sun, label: 'Beach days' },
  { icon: Utensils, label: 'Chef dinner' },
]
const ROOMS = [
  { name: 'Garden room', price: '$1,600', picked: true },
  { name: 'Pool suite', price: '$1,900', picked: false },
]

/* Step 1: the trip page fills in, piece by piece, on a phone. */
export function BuildTripVisual() {
  const t = useLoop(7)
  return (
    <div className="mx-auto w-[300px] overflow-hidden rounded-[2.2rem] border-[10px] border-ink bg-ground text-ink shadow-xl ring-1 ring-white/20">
      <div className="flex h-[600px] flex-col gap-3 overflow-hidden p-3">
        <div
          className={`relative h-36 shrink-0 overflow-hidden rounded-2xl bg-royal-pale ${show(t >= 1)}`}
        >
          <img src={COVER} alt="" className="h-full w-full object-cover" />
          <span className="absolute left-2 top-2 rounded-full bg-marigold px-2 py-0.5 text-[11px] font-bold text-ink">
            Hosted by Simone
          </span>
        </div>
        <div className="min-h-[52px]">
          <div className="font-display text-xl font-extrabold leading-tight">
            {t >= 2 ? "Simone's 40th in Tulum" : ''}
            {t < 2 && <span className="inline-block h-5 w-1 animate-pulse bg-royal align-middle" />}
          </div>
          <div className={`mt-1 flex items-center gap-1 text-xs text-body ${show(t >= 2)}`}>
            <MapPin className="h-3 w-3" aria-hidden="true" /> Tulum, Mexico · Feb 11–15
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {HIGHLIGHTS.map((h, i) => (
            <div
              key={h.label}
              style={{ transitionDelay: `${i * 120}ms` }}
              className={`flex flex-col items-center gap-1 rounded-xl bg-white p-2 text-center text-[11px] font-semibold shadow-card ${show(t >= 3)}`}
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-royal-pale text-royal">
                <h.icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              {h.label}
            </div>
          ))}
        </div>
        <div className={`rounded-xl bg-white p-3 shadow-card ${show(t >= 4)}`}>
          <div className="text-[10px] font-bold uppercase tracking-wider text-royal">
            Day 1 · Arrival
          </div>
          {[
            ['2 PM', 'Shuttle from the airport'],
            ['8 PM', 'Welcome dinner'],
          ].map(([a, b]) => (
            <div key={a} className="mt-1 flex gap-3 text-xs">
              <span className="w-10 font-semibold text-royal">{a}</span>
              {b}
            </div>
          ))}
        </div>
        <div className={`grid grid-cols-2 gap-2 ${show(t >= 5)}`}>
          {ROOMS.map((r) => (
            <div
              key={r.name}
              className={`rounded-xl bg-white p-2 text-xs shadow-card ${r.picked ? 'ring-2 ring-royal' : ''}`}
            >
              <BedDouble className="h-5 w-5 text-royal" aria-hidden="true" />
              <div className="mt-1 font-semibold">{r.name}</div>
              <div className="text-body">{r.price} each</div>
            </div>
          ))}
        </div>
        <div
          className={`mt-auto rounded-xl bg-royal py-2.5 text-center text-sm font-semibold text-white ${show(t >= 6)}`}
        >
          I want to join
        </div>
      </div>
    </div>
  )
}

/* Step 3: a payment lands and the books update themselves. Wide, like Trip Control on a laptop. */
const CREW = [
  { name: 'Kendra W.', paid: 1200 },
  { name: 'Marcus T.', paid: 1200 },
  { name: 'Priya S.', paid: 1600 },
  { name: 'Jordan L.', paid: 400 },
]
const PRICE = 1600
const TOTAL = 32000
const usd = (n: number) => `$${n.toLocaleString('en-US')}`

export function BookkeepingVisual() {
  const t = useLoop(5, 900, 2800)
  const landed = t >= 2
  const collected = 22000 + (landed ? 400 : 0)
  return (
    <div className="relative mx-auto w-full max-w-[520px] py-6">
      <div className="overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-xl">
        <div className="flex gap-1.5 border-b border-line bg-ground px-4 py-3">
          <span className="h-3 w-3 rounded-full bg-line" />
          <span className="h-3 w-3 rounded-full bg-line" />
          <span className="h-3 w-3 rounded-full bg-line" />
        </div>
        <div className="p-5">
          <div className="text-sm font-semibold text-body">Trip Financials</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-display text-3xl font-extrabold tabular-nums">
              {usd(collected)}
            </span>
            <span className="text-sm text-body">of {usd(TOTAL)} collected</span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-royal-pale">
            <div
              className="h-full rounded-full bg-royal transition-all duration-700"
              style={{ width: `${(collected / TOTAL) * 100}%` }}
            />
          </div>
          <ul className="mt-4 divide-y divide-line text-sm">
            {CREW.map((g, i) => {
              const now = i === 0 && landed ? g.paid + 400 : g.paid
              const left = PRICE - now
              return (
                <li
                  key={g.name}
                  className={`flex items-center justify-between gap-2 px-1 py-2.5 transition-colors duration-500 ${
                    i === 0 && t >= 3 ? 'bg-royal-pale/60' : ''
                  }`}
                >
                  <span className="font-semibold">{g.name}</span>
                  <span className="flex items-center gap-3">
                    <span className="tabular-nums text-body">{usd(now)} paid</span>
                    {left === 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-royal px-2 py-0.5 text-xs font-semibold text-white">
                        <Check className="h-3 w-3" aria-hidden="true" /> Paid in full
                      </span>
                    ) : (
                      <span className="rounded-full bg-ground px-2 py-0.5 text-xs font-semibold text-body">
                        {usd(left)} left
                      </span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </div>
      <div
        className={`absolute right-3 top-0 flex items-center gap-2 rounded-xl bg-ink px-3 py-2 text-sm text-white shadow-xl ring-1 ring-white/20 ${show(t >= 1)}`}
      >
        <Mail className="h-4 w-4 text-marigold" aria-hidden="true" />
        Zelle receipt from Kendra · $400
      </div>
      <div
        className={`absolute bottom-0 left-3 flex items-center gap-2 rounded-xl bg-marigold px-3 py-2 text-sm font-semibold text-ink shadow-xl ${show(t >= 3)}`}
      >
        <PartyPopper className="h-4 w-4" aria-hidden="true" />
        Matched to Kendra. Her balance is updated.
      </div>
    </div>
  )
}

/* Step 1 with the finished page beside it: the published page on a laptop, the phone building in front. */
export function BuildTripWithPage() {
  return (
    <div className="relative mx-auto h-[470px] w-full max-w-[520px] sm:h-[560px]">
      <div className="absolute right-0 top-0 w-[82%] overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
        <div className="flex items-center gap-1.5 border-b border-line bg-ground px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="h-2.5 w-2.5 rounded-full bg-line" />
          <span className="ml-3 truncate rounded-md bg-white px-2 py-0.5 text-[11px] text-body">
            travel-hq.app/t/simones-40th
          </span>
        </div>
        <img
          src="/features/trip-desktop.webp"
          alt="The finished trip page on a laptop"
          className="block w-full"
        />
      </div>
      <div className="absolute bottom-0 left-0 origin-bottom-left scale-[0.62] sm:scale-[0.75]">
        <BuildTripVisual />
      </div>
    </div>
  )
}

/* Step 2: the link goes into the group chat, the crew signs up, and the organizer says who's in. */
const SIGNUPS = [
  { name: 'Kendra W.', reply: 'I’m in!', at: 2 },
  { name: 'Marcus T.', reply: 'Count me in', at: 3 },
  { name: 'Priya S.', reply: 'Signing now', at: 4 },
]
export function InviteVisual() {
  const t = useLoop(8, 700, 2600)
  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-4">
      <div className="rounded-2xl bg-ink p-4 text-white shadow-xl ring-1 ring-white/15">
        <div className="text-xs font-semibold text-white/60">Simone’s 40th crew · group chat</div>
        <div
          className={`mt-3 ml-auto w-[78%] rounded-2xl rounded-br-sm bg-royal p-2 ${show(t >= 1)}`}
        >
          <div className="overflow-hidden rounded-xl bg-white text-ink">
            <img src={COVER} alt="" className="h-20 w-full object-cover" />
            <div className="p-2">
              <div className="text-sm font-bold">Simone’s 40th in Tulum</div>
              <div className="text-[11px] text-body">travel-hq.app · Feb 11–15 · $1,600</div>
            </div>
          </div>
          <div className="px-1 pt-1.5 text-sm">Sign up here, spots are limited</div>
        </div>
        <div className="mt-2 flex flex-col gap-1.5">
          {SIGNUPS.map((s) => (
            <div
              key={s.name}
              className={`w-fit rounded-2xl rounded-bl-sm bg-white/10 px-3 py-1.5 text-sm ${show(t >= s.at)}`}
            >
              <span className="font-semibold text-marigold">{s.name.split(' ')[0]}</span> {s.reply}
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-line bg-white p-4 text-ink shadow-xl">
        <div className="text-sm font-semibold text-body">Guest list</div>
        <ul className="mt-2 divide-y divide-line text-sm">
          {SIGNUPS.map((s, i) => {
            const accepted = t >= 6 + (i === 0 ? 0 : 1) && i < 2
            return (
              <li
                key={s.name}
                className={`flex items-center justify-between py-2 ${show(t >= s.at + 1)}`}
              >
                <span>
                  <span className="font-semibold">{s.name}</span>
                  <span className="ml-2 text-xs text-body">Signed the agreement</span>
                </span>
                {accepted ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-royal px-2 py-0.5 text-xs font-semibold text-white">
                    <Check className="h-3 w-3" aria-hidden="true" /> Accepted
                  </span>
                ) : (
                  <span className="rounded-lg border border-royal px-2 py-0.5 text-xs font-semibold text-royal">
                    Accept
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
