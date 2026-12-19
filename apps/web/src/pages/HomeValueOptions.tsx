import { useState } from 'react'
import {
  ArrowRight,
  Banknote,
  BellRing,
  BookOpen,
  Building2,
  CreditCard,
  Hourglass,
  Scissors,
  Smartphone,
  Sparkles,
  User,
} from 'lucide-react'

// DESIGN EXPERIMENT, review only (CLAUDE.md "Design experiments"): options for the homepage's money section, picked
// with ?value=a..f on /. When the owner picks one, keep it, delete the rest, this comment, ReviewSwitch and the
// parameter handling in HomePage.tsx.

// The worked example every option uses. Fees are from public pricing pages (December 2026): trip booking sites
// charge about 4% (6% on starter plans), card checkout is 2.9% + 30¢ a payment, and payouts take 2–3 business days
// (a first payout can take 7–14).
const GUESTS = 20
const PRICE = 1500
const PAYMENTS_EACH = 3
const POT = GUESTS * PRICE
const SITE_RATE = 0.04
const SITE_FEE = POT * SITE_RATE

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`

const FOOTNOTE = `Example: ${GUESTS} friends paying ${usd(PRICE)} each, in ${PAYMENTS_EACH} payments. Fees from public pricing pages: trip booking sites about 4% (6% on starter plans), card checkout 2.9% + 30¢ a payment.`

export const VALUE_OPTIONS = [
  { key: 'a', label: 'A' },
  { key: 'b', label: 'B' },
  { key: 'c', label: 'C' },
  { key: 'd', label: 'D' },
  { key: 'e', label: 'E' },
  { key: 'f', label: 'F' },
]

export function ValueOption({ option }: { option: string }) {
  switch (option) {
    case 'a':
      return <TwoReceipts />
    case 'b':
      return <TwoRoutes />
    case 'c':
      return <FeeCalculator />
    case 'd':
      return <CutBill />
    case 'e':
      return <TwoPhones />
    case 'f':
      return <PriceTag />
    default:
      return null
  }
}

function Section({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return (
    <section className={light ? 'bg-white py-16' : 'bg-ink py-16 text-white'}>
      <div className="mx-auto max-w-[1120px] px-5">{children}</div>
    </section>
  )
}

function Footnote({ light }: { light?: boolean }) {
  return (
    <p className={`mt-8 text-sm italic ${light ? 'text-muted' : 'text-white/60'}`}>* {FOOTNOTE}</p>
  )
}

/* A: two receipts for the same trip, one through a booking site, one straight to you. */
function TwoReceipts() {
  const rows = (fee: string, arrives: string) => [
    [`${GUESTS} friends × ${usd(PRICE)}`, usd(POT)],
    ['Processing fee', fee],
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
        <div className="grid gap-5 sm:grid-cols-2">
          <Receipt
            title="Through a trip booking site"
            rows={rows(`−${usd(SITE_FEE)}`, '2–3 business days')}
            total={usd(POT - SITE_FEE)}
          />
          <Receipt
            title="Straight to you, with Travel HQ"
            rows={rows('$0', 'When they hit send')}
            total={usd(POT)}
            stamp={`You keep ${usd(SITE_FEE)}`}
          />
        </div>
      </div>
      <Footnote />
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
            className={`font-semibold ${v.startsWith('−') ? 'text-red-600' : ''} ${
              v === '$0' ? 'text-royal' : ''
            }`}
          >
            {v}
          </span>
        </div>
      ))}
      <div className="border-t border-dashed border-line" />
      <div className="flex items-baseline justify-between">
        <span className="font-semibold">You get</span>
        <span className="font-display text-3xl font-extrabold">{total}</span>
      </div>
      {stamp && (
        <span className="absolute -right-3 -top-4 rotate-[8deg] bg-marigold border-ink text-ink rounded-lg border-2 px-2 py-1 font-display text-sm font-extrabold uppercase ">
          {stamp}
        </span>
      )}
    </div>
  )
}

/* B: the route the money takes. Other tools stand in the middle; Travel HQ stands beside it. */
function TwoRoutes() {
  return (
    <Section>
      <h2 className="max-w-[40rem] text-4xl font-extrabold leading-tight">
        Other tools stand between your crew and your money.
        <span className="text-marigold"> We stand beside it.</span>
      </h2>
      <div className="mt-10 flex flex-col gap-6">
        <div className="rounded-2xl bg-white/5 p-5">
          <span className="text-sm font-semibold uppercase tracking-wider text-white/60">
            The usual way
          </span>
          <div className="mt-4 flex flex-col items-stretch gap-2 md:flex-row md:items-center">
            <Stop icon={User} label="Your friend" />
            <Toll text="card fee" />
            <Stop icon={CreditCard} label="Checkout" />
            <Toll text={`site fee ${SITE_RATE * 100}%`} />
            <Stop icon={Building2} label="Trip site holds it" />
            <Toll text="2–3 days" icon={Hourglass} />
            <Stop icon={User} label="You, minus fees" dim />
          </div>
        </div>
        <div className="rounded-2xl bg-white/10 p-5 ring-2 ring-marigold">
          <span className="text-sm font-semibold uppercase tracking-wider text-marigold">
            The Travel HQ way
          </span>
          <div className="mt-4 flex flex-col items-stretch gap-2 md:flex-row md:items-center">
            <Stop icon={User} label="Your friend" />
            <div className="flex flex-1 items-center justify-center gap-2 py-1 text-white/80">
              <span className="hidden h-0.5 flex-1 bg-marigold md:block" />
              <span className="rounded-full bg-marigold px-3 py-1 text-sm font-semibold text-ink">
                Zelle, Cash App, Venmo or cash
              </span>
              <ArrowRight className="hidden h-5 w-5 text-marigold md:block" aria-hidden="true" />
            </div>
            <Stop icon={User} label={`You, all ${usd(PRICE)}`} />
          </div>
          <div className="mt-4 flex items-center gap-3 rounded-xl bg-royal px-4 py-3">
            <BookOpen className="h-5 w-5 shrink-0 text-marigold" aria-hidden="true" />
            <span>
              Travel HQ keeps the record: who paid, what&apos;s left, who&apos;s late. We never
              touch the money.
            </span>
          </div>
        </div>
      </div>
      <Footnote />
    </Section>
  )
}

function Stop({ icon: Icon, label, dim }: { icon: typeof User; label: string; dim?: boolean }) {
  return (
    <div
      className={`flex items-center gap-2 rounded-xl px-3 py-2 md:flex-col md:text-center ${
        dim ? 'bg-white/5 text-white/60' : 'bg-white/10'
      }`}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-royal-pale text-royal">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="text-sm font-semibold">{label}</span>
    </div>
  )
}

function Toll({ text, icon: Icon }: { text: string; icon?: typeof User }) {
  return (
    <div className="flex flex-1 items-center justify-center gap-2 py-1">
      <span className="hidden h-px flex-1 border-t border-dashed border-white/30 md:block" />
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 px-2.5 py-0.5 text-xs font-semibold text-red-200">
        {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
        {text}
      </span>
      <span className="hidden h-px flex-1 border-t border-dashed border-white/30 md:block" />
    </div>
  )
}

/* C: a calculator. Move the sliders, see what a fee would take from your trip. */
function FeeCalculator() {
  const [guests, setGuests] = useState(GUESTS)
  const [price, setPrice] = useState(PRICE)
  const pot = guests * price
  const site = pot * SITE_RATE
  const card = pot * 0.029 + guests * PAYMENTS_EACH * 0.3
  return (
    <Section>
      <div className="grid gap-10 md:grid-cols-[1fr_1.1fr] md:items-center">
        <div className="flex flex-col gap-4">
          <h2 className="text-4xl font-extrabold leading-tight">
            What would fees take
            <br />
            <span className="text-marigold">from your trip?</span>
          </h2>
          <p className="text-lg text-white/80">
            Move the sliders. Then remember the Travel HQ number never changes.
          </p>
        </div>
        <div className="flex flex-col gap-5 rounded-2xl bg-white p-6 text-ink">
          <Slider
            label="Friends going"
            value={guests}
            min={4}
            max={60}
            step={1}
            show={String(guests)}
            onChange={setGuests}
          />
          <Slider
            label="Price each"
            value={price}
            min={200}
            max={5000}
            step={50}
            show={usd(price)}
            onChange={setPrice}
          />
          <div className="rounded-xl bg-ground px-4 py-3 text-center">
            <span className="text-sm text-muted">Your trip collects</span>
            <div className="font-display text-3xl font-extrabold">{usd(pot)}</div>
          </div>
          <dl className="flex flex-col gap-2">
            <FeeRow label="Trip booking site (about 4%)" value={`−${usd(site)}`} />
            <FeeRow label="Card checkout (2.9% + 30¢)" value={`−${usd(card)}`} />
            <FeeRow label="Travel HQ" value="$0" win />
          </dl>
        </div>
      </div>
      <Footnote />
    </Section>
  )
}

function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  show: string
  onChange: (n: number) => void
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between font-semibold">
        {props.label}
        <span className="text-royal">{props.show}</span>
      </span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="h-11 w-full accent-royal"
      />
    </label>
  )
}

function FeeRow({ label, value, win }: { label: string; value: string; win?: boolean }) {
  return (
    <div
      className={`flex items-center justify-between rounded-xl px-4 py-3 ${
        win ? 'bg-royal text-white' : 'bg-ground'
      }`}
    >
      <dt className="font-semibold">{label}</dt>
      <dd
        className={`font-display text-2xl font-extrabold ${win ? 'text-marigold' : 'text-red-600'}`}
      >
        {value}
      </dd>
    </div>
  )
}

/* D: one friend's payment as a bill, with the fee cut off the end. */
function CutBill() {
  const fee = PRICE * SITE_RATE
  return (
    <Section>
      <h2 className="text-4xl font-extrabold leading-tight">
        Every payment through a trip site gets a haircut.
        <span className="text-marigold"> Ours don&apos;t.</span>
      </h2>
      <div className="mt-10 grid gap-8 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <span className="text-sm font-semibold uppercase tracking-wider text-white/60">
            Kendra&apos;s payment, through a trip site
          </span>
          <div className="flex items-center">
            <Bill amount={usd(PRICE - fee)} className="flex-1 rounded-r-none" />
            <div className="relative flex h-32 flex-col justify-center border-l-2 border-dashed border-white/70">
              <Scissors
                className="absolute -left-[13px] -top-4 h-6 w-6 rotate-90 text-white"
                aria-hidden="true"
              />
            </div>
            <div className="ml-3 flex h-24 w-20 rotate-12 flex-col items-center justify-center rounded-lg bg-red-500/80 text-center">
              <span className="font-display text-xl font-extrabold">−{usd(fee)}</span>
              <span className="text-xs">fee</span>
            </div>
          </div>
          <span className="text-white/70">
            Times {GUESTS} friends: <strong className="text-white">{usd(SITE_FEE)} gone</strong>.
          </span>
        </div>
        <div className="flex flex-col gap-3">
          <span className="text-sm font-semibold uppercase tracking-wider text-marigold">
            Kendra&apos;s payment, with Travel HQ
          </span>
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
      <Banknote className="h-10 w-10 text-royal" aria-hidden="true" />
      <span className="font-display text-5xl font-extrabold">{amount}</span>
    </div>
  )
}

/* E: two phones the day payments come in. */
function TwoPhones() {
  return (
    <Section>
      <div className="grid gap-10 md:grid-cols-[1fr_1.3fr] md:items-center">
        <div className="flex flex-col gap-4">
          <h2 className="text-4xl font-extrabold leading-tight">
            Deposit day, two ways.
            <br />
            <span className="text-marigold">Only one of them is fun.</span>
          </h2>
          <p className="text-lg text-white/80">
            Your crew pays you the way they already do. Travel HQ checks them off and tells everyone
            what&apos;s left. No payouts to wait on, no fees to explain.
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Phone
            title="Through a trip site"
            dim
            notes={[
              {
                app: 'Trip site',
                text: `Kendra paid ${usd(PRICE)}. ${usd(PRICE * SITE_RATE)} fee taken.`,
              },
              { app: 'Trip site', text: 'Your payout is scheduled for Thursday.' },
              { app: 'Trip site', text: 'First payout under review (7–14 days).' },
            ]}
          />
          <Phone
            title="With Travel HQ"
            notes={[
              { app: 'Zelle', text: `Kendra sent you ${usd(PRICE)}.` },
              { app: 'Travel HQ', text: `Kendra's paid in full. 19 to go.` },
              { app: 'Cash App', text: `Marcus sent you ${usd(PRICE)}.` },
            ]}
          />
        </div>
      </div>
      <Footnote />
    </Section>
  )
}

function Phone({
  title,
  notes,
  dim,
}: {
  title: string
  notes: { app: string; text: string }[]
  dim?: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <span
        className={`text-sm font-semibold uppercase tracking-wider ${dim ? 'text-white/60' : 'text-marigold'}`}
      >
        {title}
      </span>
      <div
        className={`flex flex-col gap-2 rounded-[32px] border-[6px] p-3 pb-10 ${
          dim ? 'border-white/20 bg-white/5' : 'border-marigold bg-royal'
        }`}
      >
        <span className="text-center font-display text-3xl font-extrabold text-white/90">9:41</span>
        {notes.map((n) => (
          <div key={n.text} className="flex gap-2 rounded-2xl bg-white/90 p-3 text-ink">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-royal-pale text-royal">
              {n.app === 'Travel HQ' ? (
                <BellRing className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Smartphone className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-xs font-semibold text-muted">{n.app}</span>
              <span className="text-sm">{n.text}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/* F: a price tag. The whole trip runs free; the extras are paid; fees are zero either way. */
function PriceTag() {
  return (
    <Section light>
      <div className="grid gap-10 md:grid-cols-[1fr_1.2fr] md:items-center">
        <div className="relative mx-auto flex w-full max-w-[340px] flex-col items-center gap-2 rounded-[28px] bg-royal px-8 pb-10 pt-14 text-center text-white">
          <span className="absolute top-5 h-5 w-5 rounded-full bg-white" />
          <span className="font-display text-8xl font-extrabold text-marigold">$0</span>
          <span className="text-xl font-semibold">to run the whole trip</span>
          <span className="mt-3 border-t border-white/20 pt-3 font-display text-4xl font-extrabold text-marigold">
            0%
          </span>
          <span className="text-xl font-semibold">of your crew&apos;s money</span>
        </div>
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
            * A trip booking site taking 4% would keep {usd(SITE_FEE)} of a {usd(POT)} trip.
          </p>
        </div>
      </div>
    </Section>
  )
}
