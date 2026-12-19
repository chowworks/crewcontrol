import {
  Banknote,
  BellRing,
  CalendarClock,
  Check,
  FileSignature,
  Link2,
  Megaphone,
  PenLine,
  Scissors,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LogoMark } from '@/components/Logo'

// The homepage's and the pricing page's "why Travel HQ" sections (picked by the owner, 2026-12-18). Homepage:
// ChoreList, QuestionsAnswered, OneLink, PriceTag. Pricing page: ZeroTag in its header, Beliefs, CutBill, then
// TwoReceipts after the plans.

// The worked example every section uses: a made-up site taking 10% (owner's pick, 2026-12-18). Public pricing pages
// (December 2026) showed trip booking sites at about 4–6%, so the copy calls it an example and never cites a source.
const GUESTS = 20
const PRICE = 1500
const PAYMENTS_EACH = 3
const POT = GUESTS * PRICE
const SITE_RATE = 0.1
const SITE_FEE = POT * SITE_RATE

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

const FOOTNOTE = `Example: ${GUESTS} friends paying ${usd(PRICE)} each, in ${PAYMENTS_EACH} payments, on a site that takes a 10% fee.`

function Section({
  children,
  light,
  ground,
}: {
  children: React.ReactNode
  light?: boolean
  ground?: boolean
}) {
  return (
    <section className={ground ? 'py-16' : light ? 'bg-white py-16' : 'bg-ink py-16 text-white'}>
      <div className="mx-auto max-w-[1120px] px-5">{children}</div>
    </section>
  )
}

function Footnote({ light, text = FOOTNOTE }: { light?: boolean; text?: string }) {
  return <p className={`mt-8 text-sm italic ${light ? 'text-muted' : 'text-white/60'}`}>* {text}</p>
}

// The receipts switch between a small and a big trip (Reggie's idea, owner's ask, 2026-12-19), both at the same
// made-up 10% as Kendra's bill, in round numbers: small is 10 friends at $1,000 ($11,000 vs $10,000), big is the
// 20-friend example ($33,000 vs $30,000). The footnote gives no rate.
const SMALL_GUESTS = 10
const SMALL_PRICE = 1000
const RECEIPT_TRIPS = {
  small: {
    label: 'Small trip',
    guests: SMALL_GUESTS,
    price: SMALL_PRICE,
    fees: SMALL_GUESTS * SMALL_PRICE * SITE_RATE,
  },
  big: { label: 'Big trip', guests: GUESTS, price: PRICE, fees: SITE_FEE },
} as const
type ReceiptTrip = keyof typeof RECEIPT_TRIPS

/* Pricing page: two receipts for the same trip, one through a booking site, one straight to you. */
export function TwoReceipts() {
  const [size, setSize] = useState<ReceiptTrip>('small')
  const trip = RECEIPT_TRIPS[size]
  const pot = trip.guests * trip.price
  // The big number is the total trip cost, so lower is better and lower is Travel HQ (owner's ask,
  // 2026-12-19: readers look for what they pay, not what they get).
  const rows = (fees: string, arrives: string) => [
    [`${trip.guests} friends × ${usd(trip.price)}`, usd(pot)],
    ['Processing fees', fees],
    ['Money arrives', arrives],
  ]
  return (
    <Section>
      <div className="grid gap-10 md:grid-cols-[1fr_1.4fr] md:items-center">
        <div className="flex flex-col gap-4">
          <h2 className="text-4xl font-extrabold leading-tight">
            Same trip. Same crew.
            <br />
            <span className="text-marigold">Very different receipt.</span>
          </h2>
          <p className="text-lg text-white/80">
            Trip sites take a cut of every payment and hold the money for days. With Travel HQ your
            crew pays you directly, so the whole pot is yours the moment they hit send.
          </p>
        </div>
        <div className="flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="flex flex-col gap-3">
              <h3 className="flex min-h-[40px] items-center text-xl font-extrabold text-white/80">
                A typical trip planning site
              </h3>
              <Receipt
                title="Your receipt"
                rows={rows(`+${usd(trip.fees)}`, '2–3 business days')}
                total={usd(pot + trip.fees)}
              />
            </div>
            <div className="flex flex-col gap-3">
              <h3 className="flex min-h-[40px] items-center gap-2 text-xl font-extrabold text-marigold">
                <LogoMark className="h-8 w-8" />
                Travel HQ
              </h3>
              <Receipt
                title="Your receipt"
                rows={rows('$0', 'When they hit send')}
                total={usd(pot)}
                stamp={`You saved ${usd(trip.fees)}`}
              />
            </div>
          </div>
          <div
            role="radiogroup"
            aria-label="Trip size"
            className="mt-4 flex w-fit gap-1 self-center rounded-full bg-white/10 p-1"
          >
            {(Object.keys(RECEIPT_TRIPS) as ReceiptTrip[]).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={size === key}
                onClick={() => setSize(key)}
                className={`min-h-[44px] rounded-full px-5 text-base font-bold transition-colors ${
                  size === key ? 'bg-marigold text-ink' : 'text-white/80 hover:text-white'
                }`}
              >
                {RECEIPT_TRIPS[key].label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <Footnote
        text={`Example: ${trip.guests} friends paying ${usd(trip.price)} each, on a site that adds ${usd(trip.fees)} in fees.`}
      />
    </Section>
  )
}

function Receipt({
  title,
  rows,
  total,
  stamp,
}: {
  title: string
  rows: string[][]
  total: string
  stamp?: string
}) {
  return (
    <div
      className={`relative flex flex-col gap-3 rounded-t-xl px-5 pb-8 pt-5 font-body text-ink ${
        stamp ? 'bg-white' : 'bg-white/85'
      }`}
    >
      <span className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</span>
      <div className="border-t border-dashed border-line" />
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 text-[15px]">
          <span className="text-body">{k}</span>
          <span
            className={`font-semibold ${v.startsWith('−') || v.startsWith('+') ? 'text-red-600' : ''} ${
              v === '$0' ? 'text-royal' : ''
            }`}
          >
            {v}
          </span>
        </div>
      ))}
      <div className="border-t border-dashed border-line" />
      <div className="flex items-baseline justify-between">
        <span className="font-semibold">Total trip cost</span>
        <span
          className={`whitespace-nowrap font-display text-4xl font-extrabold ${stamp ? 'text-royal' : ''}`}
        >
          {total}
        </span>
      </div>
      {stamp && (
        <span className="absolute -bottom-4 -right-3 rotate-[-6deg] bg-marigold border-ink text-ink rounded-lg border-2 px-2 py-1 font-display text-sm font-extrabold uppercase ">
          {stamp}
        </span>
      )}
    </div>
  )
}

/* Pricing page: one friend's payment as a bill, with a trip site's fee cut off the end. */
export function CutBill() {
  const fee = PRICE * SITE_RATE
  // The fee is snipped off Kendra's bill on a loop once the section is in view (owner's ask, 2026-12-19).
  const [billRef, seen] = useSeen<HTMLDivElement>()
  const [cut, setCut] = useState(false)
  useEffect(() => {
    if (!seen) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setCut(true)
      return
    }
    const first = window.setTimeout(() => setCut(true), 600)
    const loop = window.setInterval(() => setCut((c) => !c), 3200)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(loop)
    }
  }, [seen])
  return (
    <Section>
      <h2 className="text-4xl font-extrabold leading-tight">
        Don&apos;t take our word for it.
        <span className="text-marigold"> Do the math.</span>
      </h2>
      <p className="mt-4 text-xl font-semibold text-white sm:text-2xl">
        Kendra pays <span className="text-marigold">{usd(PRICE)}</span> for her spot. Here&apos;s
        how much of it reaches you.
      </p>
      <div className="mt-10 grid gap-8 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="flex min-h-[40px] items-center text-2xl font-extrabold text-white/80">
            A typical trip planning site
          </h3>
          <div ref={billRef} className="flex items-center">
            <Bill amount={usd(cut ? PRICE - fee : PRICE)} className="flex-1 rounded-r-none" />
            <div className="relative flex h-32 flex-col justify-center border-l-2 border-dashed border-white/70">
              <Scissors
                className={`absolute -left-[13px] h-6 w-6 rotate-90 text-white transition-all duration-700 ${
                  cut ? 'top-[calc(100%-8px)]' : '-top-4'
                }`}
                aria-hidden="true"
              />
            </div>
            <div
              className={`flex shrink-0 flex-col items-center justify-center text-center transition-all duration-700 ${
                cut
                  ? 'ml-3 h-28 w-28 translate-y-2 rotate-12 rounded-lg bg-red-500/90'
                  : 'ml-0 h-32 w-28 rounded-r-2xl bg-white/85'
              }`}
            >
              <span
                className={`font-display text-3xl font-extrabold transition-opacity duration-500 ${
                  cut ? 'opacity-100' : 'opacity-0'
                }`}
              >
                −{usd(fee)}
              </span>
              <span
                className={`px-2 text-xs font-semibold leading-tight transition-opacity duration-500 ${
                  cut ? 'opacity-100' : 'opacity-0'
                }`}
              >
                processing fee
              </span>
            </div>
          </div>
          <span className="text-white/70">
            Times {GUESTS} friends: <strong className="text-white">{usd(SITE_FEE)} gone</strong>.
          </span>
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="flex min-h-[40px] items-center gap-2 text-2xl font-extrabold text-marigold">
            <LogoMark className="h-9 w-9" />
            Travel HQ
          </h3>
          <Bill amount={usd(PRICE)} whole />
          <span className="text-white/70">
            Times {GUESTS} friends: <strong className="text-marigold">all {usd(POT)}</strong>,
            straight to you.
          </span>
        </div>
      </div>
      <Footnote />
    </Section>
  )
}

function Bill({
  amount,
  whole,
  className = '',
}: {
  amount: string
  whole?: boolean
  className?: string
}) {
  return (
    <div
      className={`relative flex h-32 items-center justify-between overflow-hidden rounded-2xl px-6 ${
        whole ? 'bg-marigold text-ink' : 'bg-white/85 text-ink'
      } ${className}`}
    >
      <span className="absolute inset-2 rounded-xl border-2 border-ink/15" />
      <Banknote className="hidden h-10 w-10 text-royal sm:block" aria-hidden="true" />
      <span className="ml-auto font-display text-5xl font-extrabold">{amount}</span>
    </div>
  )
}

/* F: a price tag. The whole trip runs free; the extras are paid; fees are zero either way. */
export function PriceTag() {
  return (
    <Section light>
      <div className="grid gap-10 md:grid-cols-[1fr_1.2fr] md:items-center">
        <ZeroTag />
        <div className="flex flex-col gap-4">
          <h2 className="text-4xl font-extrabold leading-tight">
            Free to run the trip. Zero fees, ever.
          </h2>
          <p className="text-lg text-body">
            The trip page, sign-ups and signatures, payment plans, balances, reminders and updates:
            all free. Your crew pays you directly, so there&apos;s nothing for us to skim.
          </p>
          <div className="flex items-start gap-3 rounded-xl bg-royal-pale px-4 py-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-royal" aria-hidden="true" />
            <span className="text-body">
              Want the fun extras, like the room planner, gift a spot or texting your crew? Those
              are paid features. Your crew&apos;s money still never passes through us.
            </span>
          </div>
          <p className="text-sm italic text-muted">
            * A trip site taking 10% would keep {usd(SITE_FEE)} of a {usd(POT)} trip.
          </p>
          <Link
            to="/pricing"
            className="inline-flex min-h-[44px] w-fit items-center rounded-xl border-2 border-royal px-5 font-semibold text-royal hover:bg-royal-pale"
          >
            See pricing
          </Link>
        </div>
      </div>
    </Section>
  )
}

/* G: the money questions every organizer gets, each answered on the trip once. */
const QUESTIONS = [
  { who: 'Kendra', text: 'did you get my $500??' },
  { who: 'Marcus', text: 'how much do I still owe' },
  { who: 'Dana', text: "when's the next payment due" },
  { who: 'You', text: "ok who hasn't paid yet 😩" },
]

export function QuestionsAnswered() {
  return (
    <Section ground>
      <h2 className="max-w-[44rem] text-4xl font-extrabold leading-tight">
        Every question, answered before anyone asks.
      </h2>
      <p className="mt-2 max-w-[44rem] text-lg text-body">
        Each guest sees their own plan, what they&apos;ve paid and what&apos;s next. You see the
        whole crew at a glance. The group chat goes back to memes.
      </p>
      <div className="mt-10 grid gap-8 md:grid-cols-[1fr_1.2fr] md:items-center">
        <div className="flex flex-col gap-3" aria-label="Questions from the group chat">
          {QUESTIONS.map((m, i) => (
            <div
              key={m.text}
              className={`flex max-w-[90%] items-start gap-2 ${m.who === 'You' ? 'self-end' : ''}`}
            >
              <Num n={i + 1} />
              <div
                className={`flex flex-col rounded-2xl px-4 py-2.5 ${
                  m.who === 'You'
                    ? 'rounded-br-md bg-royal text-white'
                    : 'rounded-bl-md bg-white shadow-card'
                }`}
              >
                <span
                  className={`text-xs font-semibold ${m.who === 'You' ? 'text-white/70' : 'text-muted'}`}
                >
                  {m.who}
                </span>
                <span className="text-[17px]">{m.text}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-white p-5 shadow-[0_12px_40px_rgba(15,28,46,0.14)] ring-1 ring-rule">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Kendra&apos;s plan, on her trip page
            </span>
            <ul className="mt-3 flex flex-col gap-2">
              <PlanRow n={1} label="Deposit" amount="$500" state="Got it Oct 1" done />
              <PlanRow n={0} label="Payment 2" amount="$500" state="Got it Nov 1" done />
              <PlanRow n={3} label="Payment 3" amount="$500" state="Due Jan 15" />
            </ul>
            <div className="mt-3 flex items-center justify-between rounded-xl bg-royal-pale px-4 py-3">
              <span className="flex items-center gap-2 font-semibold">
                <Num n={2} />
                Left to pay
              </span>
              <span className="font-display text-2xl font-extrabold text-royal">$500</span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-ink px-5 py-4 text-white">
            <span className="flex items-center gap-2 font-semibold">
              <Num n={4} />
              Your view: paid in full
            </span>
            <span className="flex items-center gap-3">
              <span className="h-2 w-28 overflow-hidden rounded-full bg-white/20 sm:w-40">
                <span className="block h-full w-[70%] rounded-full bg-marigold" />
              </span>
              <span className="whitespace-nowrap font-display text-xl font-extrabold">
                14 of 20
              </span>
            </span>
          </div>
        </div>
      </div>
    </Section>
  )
}

function Num({ n }: { n: number }) {
  return (
    <span className="mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-marigold font-display text-xs font-extrabold text-ink">
      {n}
    </span>
  )
}

function PlanRow(props: {
  n: number
  label: string
  amount: string
  state: string
  done?: boolean
}) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl bg-ground px-4 py-3">
      <span className="flex items-center gap-2">
        {props.done ? (
          <span className="grid h-6 w-6 place-items-center rounded-full bg-royal text-white">
            <Check className="h-4 w-4" aria-hidden="true" />
          </span>
        ) : (
          <Num n={props.n} />
        )}
        <span className="font-semibold">{props.label}</span>
        <span className="text-body">{props.amount}</span>
      </span>
      <span
        className={`flex items-center gap-2 text-sm font-semibold ${props.done ? 'text-muted' : 'text-royal'}`}
      >
        {props.state}
        {props.done && props.n > 0 && <Num n={props.n} />}
      </span>
    </li>
  )
}

/* H: one link holds what the spreadsheet, the form, the payment app and the thread used to. */
const HUB = [
  { icon: Sparkles, title: 'The trip page', line: 'Photos, dates, price, the plan.' },
  { icon: FileSignature, title: 'Join and sign', line: 'One form, one signature, done.' },
  { icon: Wallet, title: 'Payment plans', line: 'Deposit, then installments.' },
  { icon: Users, title: "Who's paid", line: 'Every balance, always current.' },
  { icon: CalendarClock, title: 'Reminders', line: 'Due dates nudge for you.' },
  { icon: Megaphone, title: 'Announcements', line: 'One update reaches everyone.' },
]
const REPLACES = [
  'The spreadsheet',
  'The Google Form',
  'Scrolling payment apps',
  'The 300-message thread',
]

export function OneLink() {
  const [listRef, seen] = useSeen<HTMLUListElement>()
  return (
    <Section>
      <div className="flex flex-col items-center text-center">
        <h2 className="max-w-[44rem] text-4xl font-extrabold leading-tight">
          One link runs the whole trip.
        </h2>
        <div className="mt-6 inline-flex items-center gap-2 rounded-full bg-marigold px-5 py-3 font-semibold text-ink">
          <Link2 className="h-5 w-5" aria-hidden="true" />
          travel-hq.app/t/simones-40th
        </div>
      </div>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 md:grid-cols-3">
        {HUB.map((h) => (
          <li key={h.title} className="flex items-start gap-3 rounded-2xl bg-white/10 p-5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
              <h.icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="flex flex-col">
              <span className="text-lg font-extrabold">{h.title}</span>
              <span className="text-white/75">{h.line}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-8 flex flex-col items-center gap-3 md:flex-row md:justify-center">
        <span className="font-semibold text-white/70">Instead of</span>
        <ul ref={listRef} className="flex flex-wrap justify-center gap-2" aria-label="Crossed out">
          {REPLACES.map((r, i) => (
            <li key={r} className="rounded-full bg-white/5 px-3 py-1 text-white/60">
              <span className="relative">
                {r}
                <span
                  aria-hidden="true"
                  className={`strike-draw absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-marigold ${
                    seen ? 'strike-draw-on' : ''
                  }`}
                  style={{ animationDelay: `${i * 500}ms` }}
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-6 text-center text-lg font-semibold text-marigold">
        Free to run. Your crew pays you directly. Zero fees.
      </p>
    </Section>
  )
}

/* I: the organizer's to-do list, with Travel HQ crossing off the chasing. */
const CHORES = [
  {
    icon: Wallet,
    was: 'Text everyone what they owe',
    now: 'Each guest sees their own balance',
  },
  { icon: Check, was: 'Scroll Zelle to see who paid', now: 'Tap to check a payment off' },
  {
    icon: BellRing,
    was: 'Remind people before each due date',
    now: 'Reminders go out on their own',
  },
  {
    icon: PenLine,
    was: 'Get everyone to OK the refund rules',
    now: 'They sign when they join',
  },
  { icon: Banknote, was: 'Fix the spreadsheet. Again.', now: 'Totals, ready to download' },
  { icon: Megaphone, was: 'Answer "what day do we leave?" again', now: "It's on the trip page" },
]

export function ChoreList() {
  const [listRef, seen] = useSeen<HTMLUListElement>()
  return (
    <Section>
      <div className="grid gap-10 md:grid-cols-[1fr_1.5fr] md:items-center">
        <div className="flex flex-col gap-4">
          <h2 className="text-4xl font-extrabold leading-tight">
            Your trip to-do list,
            <br />
            <span className="text-marigold">minus the chasing.</span>
          </h2>
          <p className="text-lg text-white/80">
            You still run the trip. Travel HQ just takes the parts that make you the group&apos;s
            bill collector. Free, and your crew still pays you directly.
          </p>
        </div>
        <ul ref={listRef} className="flex flex-col gap-2 rounded-2xl bg-white/5 p-4 sm:p-5">
          {CHORES.map((c, i) => (
            <li
              key={c.was}
              className="flex flex-col gap-1 rounded-xl bg-white px-4 py-3 text-ink sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <span className="relative w-fit text-muted">
                {c.was}
                <span
                  aria-hidden="true"
                  className={`strike-draw absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-marigold ${
                    seen ? 'strike-draw-on' : ''
                  }`}
                  style={{ animationDelay: `${i * 500}ms` }}
                />
              </span>
              <span className="inline-flex shrink-0 items-center gap-2 font-semibold text-royal">
                <c.icon className="h-4 w-4" aria-hidden="true" />
                {c.now}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  )
}

/** True once the element has scrolled into view, so an animation starts where the visitor can see it. */
function useSeen<T extends Element>(): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true)
          io.disconnect()
        }
      },
      { threshold: 0.6 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return [ref, seen]
}

/* Pricing page: why running a trip should be free. */
const BELIEFS = [
  {
    icon: Wallet,
    title: "Your crew's money isn't our business",
    line: 'Payments go straight from your friends to you. We never hold them, so we never take a cut.',
  },
  {
    icon: Users,
    title: 'Organizing is already a favor',
    line: "The friend doing all the work shouldn't pay for the privilege. Running a trip start to finish costs $0.",
  },
  {
    icon: Sparkles,
    title: 'Organizers earn it with extras',
    line: 'When we charge, it’s for extras you choose, like the room planner or gifting a spot. Never a slice of a payment.',
  },
]

export function Beliefs() {
  return (
    <Section light>
      <h2 className="max-w-[44rem] text-4xl font-extrabold leading-tight">
        Why it&apos;s free. <span className="text-royal">On purpose.</span>
      </h2>
      <p className="mt-2 max-w-[44rem] text-lg text-body">
        Most trip tools make money by sitting between your friends and your money. We built Travel
        HQ the other way around.
      </p>
      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {BELIEFS.map((b) => (
          <li key={b.title} className="flex flex-col gap-3 rounded-2xl bg-ground p-6">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-royal-pale text-royal">
              <b.icon className="h-6 w-6" aria-hidden="true" />
            </span>
            <h3 className="text-xl font-extrabold">{b.title}</h3>
            <p className="text-body">{b.line}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

/** The "$0 / 0%" price tag, on the homepage's free section and the pricing page's header. */
export function ZeroTag() {
  return (
    <div className="relative mx-auto flex w-full max-w-[340px] flex-col items-center gap-2 rounded-[28px] bg-royal px-8 pb-10 pt-14 text-center text-white">
      <span className="absolute top-5 h-5 w-5 rounded-full bg-white" />
      <span className="font-display text-8xl font-extrabold text-marigold">$0</span>
      <span className="text-xl font-semibold">to run the whole trip</span>
      <span className="mt-3 border-t border-white/20 pt-3 font-display text-4xl font-extrabold text-marigold">
        0%
      </span>
      <span className="text-xl font-semibold">in fees on every payment</span>
    </div>
  )
}
