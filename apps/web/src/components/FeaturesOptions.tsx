// REVIEW ONLY (design experiment, 2026-12-19): the three /features layouts behind ?layout=1|2|3, flipped with the
// pill at the bottom left. When the owner picks one, keep it, delete the others, the pill and the parameter handling.
import {
  BedDouble,
  Bell,
  CalendarClock,
  CalendarX,
  CircleDollarSign,
  ClipboardList,
  Copy,
  FileSignature,
  Gift,
  Hourglass,
  Image,
  Share2,
  Link2,
  ListChecks,
  Lock,
  Megaphone,
  MessageCircleQuestion,
  PackagePlus,
  PiggyBank,
  Receipt,
  Rocket,
  Smartphone,
  Sparkles,
  Split,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

type Feature = { name: string; line: string; icon: LucideIcon; paid?: boolean }
type Stage = { title: string; line: string; icon: LucideIcon; features: Feature[] }

const STAGES: Stage[] = [
  {
    title: 'Build the page',
    line: 'One link with everything your crew needs to say yes.',
    icon: Link2,
    features: [
      { name: 'Your trip page', line: 'Photos, highlights, key dates and the price.', icon: Image },
      {
        name: 'Ready-to-publish check',
        line: 'We spot what guests would notice first.',
        icon: Rocket,
      },
      { name: 'Flyer and Instagram', line: 'Share pictures made from your trip.', icon: Share2 },
      { name: 'Copy a trip', line: "Run last year's trip again in a minute.", icon: Copy },
      {
        name: 'Organizer-only dates',
        line: 'Your own deadlines, out of guests’ sight.',
        icon: Lock,
        paid: true,
      },
    ],
  },
  {
    title: 'Fill the spots',
    line: 'They ask, they sign, you say yes.',
    icon: Users,
    features: [
      {
        name: 'Join form and agreement',
        line: 'Everyone signs the terms as they join.',
        icon: FileSignature,
      },
      {
        name: 'You pick who’s in',
        line: 'Accept first, pay first, or first come.',
        icon: ListChecks,
      },
      { name: 'Waitlist', line: 'Spots fill in order when someone drops.', icon: Hourglass },
      { name: 'Joining closes on time', line: 'Set the date sign-ups stop.', icon: CalendarX },
      { name: 'Gift a spot', line: 'Cover a friend, surprise or not.', icon: Gift, paid: true },
      {
        name: 'Your people',
        line: 'Invite past travelers to the next trip.',
        icon: UserPlus,
        paid: true,
      },
      {
        name: 'Trip Guest Questionnaire',
        line: 'Sizes, allergies, flights: asked once.',
        icon: ClipboardList,
        paid: true,
      },
    ],
  },
  {
    title: 'Collect the money',
    line: 'Straight to you. Zero fees.',
    icon: CircleDollarSign,
    features: [
      { name: 'Payment plans', line: 'A deposit, then installments.', icon: CalendarClock },
      { name: 'Ways to pay', line: 'Zelle, Cash App, cash: your call.', icon: Wallet },
      { name: 'Tap to check off', line: 'Every balance, always current.', icon: Receipt },
      {
        name: 'Reminders and nudges',
        line: 'Due-day and late reminders go out for you.',
        icon: Bell,
      },
      {
        name: 'Trip add-ons',
        line: 'Excursions and upgrades with a price.',
        icon: PackagePlus,
        paid: true,
      },
      {
        name: 'Some payments paid another way',
        line: 'Payment 2 goes to the resort? Covered.',
        icon: Split,
        paid: true,
      },
    ],
  },
  {
    title: 'Run the trip',
    line: 'Everyone in the know, nobody in your DMs.',
    icon: Megaphone,
    features: [
      {
        name: 'Announcements',
        line: 'One update to the whole crew, by email too.',
        icon: Megaphone,
      },
      {
        name: 'Trip Q&A',
        line: 'Answers on the page before they ask.',
        icon: MessageCircleQuestion,
      },
      { name: 'Trip Financials', line: 'What came in, what went out, downloads.', icon: PiggyBank },
      { name: 'Co-organizers', line: 'Run it with a friend.', icon: Users },
      {
        name: 'Room planner',
        line: 'Drag people into beds. Share the plan.',
        icon: BedDouble,
        paid: true,
      },
      {
        name: 'Mobile app shortcut',
        line: 'A red count of your Actions on your phone.',
        icon: Smartphone,
        paid: true,
      },
    ],
  },
]

type Shot = { src: string; phone?: boolean; alt: string }
// Screens from the fictional Tulum sample trip, one per stage.
const SHOTS: Shot[] = [
  { src: '/features/trip-phone.webp', phone: true, alt: 'A trip page on a phone' },
  { src: '/features/guests.webp', alt: 'Manage Guests on Trip Control' },
  { src: '/features/pay-phone.webp', phone: true, alt: "A guest's payment details and plan" },
  { src: '/features/financials.webp', alt: 'Trip Financials on Trip Control' },
]

function Frame({ s, className = '' }: { s: Shot; className?: string }) {
  if (s.phone)
    return (
      <div
        className={`overflow-hidden rounded-[2.2rem] border-[10px] border-ink bg-ink shadow-xl ring-1 ring-white/20 ${className}`}
      >
        <img src={s.src} alt={s.alt} className="block w-full rounded-[1.4rem]" />
      </div>
    )
  return (
    <div
      className={`overflow-hidden rounded-2xl border border-line bg-white shadow-xl ${className}`}
    >
      <div className="flex gap-1.5 border-b border-line bg-ground px-4 py-3">
        <span className="h-3 w-3 rounded-full bg-line" />
        <span className="h-3 w-3 rounded-full bg-line" />
        <span className="h-3 w-3 rounded-full bg-line" />
      </div>
      <img src={s.src} alt={s.alt} className="block w-full" />
    </div>
  )
}

function Intro({ dark }: { dark?: boolean }) {
  return (
    <section className="mx-auto max-w-[1120px] px-5 pb-8 pt-12">
      <h1 className="text-4xl font-extrabold sm:text-5xl">
        How it works.{' '}
        <span className={dark ? 'text-marigold' : 'text-royal'}>Every bit of it.</span>
      </h1>
      <p className={`mt-3 max-w-[640px] text-lg ${dark ? 'text-white/80' : 'text-body'}`}>
        Everything in the Free lists is free, start to finish. The Paid extras are the
        nice-to-haves.
      </p>
    </section>
  )
}

function Row({ f, dark, onInk }: { f: Feature; dark?: boolean; onInk?: boolean }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
          f.paid
            ? 'bg-marigold text-ink'
            : dark
              ? 'bg-white/10 text-white'
              : 'bg-royal-pale text-royal'
        }`}
      >
        <f.icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span>
        <span className="font-semibold">{f.name}</span>
        <span className={`block text-sm ${dark || onInk ? 'text-white/70' : 'text-body'}`}>
          {f.line}
        </span>
      </span>
    </li>
  )
}

/* The Free card and the Paid extras card of one stage (the part of C the owner liked). */
function StageCards({ stage, dark }: { stage: Stage; dark?: boolean }) {
  const free = stage.features.filter((f) => !f.paid)
  const paid = stage.features.filter((f) => f.paid)
  return (
    <div className="flex flex-col gap-4">
      <div
        className={`rounded-2xl p-5 ${dark ? 'bg-white/5 ring-1 ring-white/10' : 'bg-white shadow-card'}`}
      >
        <span
          className={`text-sm font-semibold uppercase tracking-wider ${dark ? 'text-white/70' : 'text-royal'}`}
        >
          Free
        </span>
        <ul className="mt-3 flex flex-col gap-3">
          {free.map((f) => (
            <Row key={f.name} f={f} dark={dark} />
          ))}
        </ul>
      </div>
      <div
        className={`rounded-2xl p-5 text-white ${dark ? 'bg-marigold/10 ring-1 ring-marigold/50' : 'bg-ink'}`}
      >
        <span className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-marigold">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Paid extras
        </span>
        <ul className="mt-3 flex flex-col gap-3">
          {paid.map((f) => (
            <Row key={f.name} f={f} dark={dark} onInk />
          ))}
        </ul>
      </div>
    </div>
  )
}

function StepDot({ n, dark }: { n: number; dark?: boolean }) {
  return (
    <span
      className={`absolute -left-[46px] top-1 grid h-10 w-10 place-items-center rounded-full font-display font-extrabold sm:-left-[62px] ${
        dark ? 'bg-marigold text-ink' : 'bg-royal text-white'
      }`}
    >
      {n}
    </span>
  )
}

/* 1: C as it was: the numbered timeline, each stage with its screen beside its Free and Paid extras cards. */
export function Layout1() {
  return (
    <>
      <Intro />
      <section className="mx-auto max-w-[1120px] px-5 pb-16">
        <ol className="relative flex flex-col gap-16 border-l-4 border-royal-pale pl-6 sm:pl-10">
          {STAGES.map((s, i) => (
            <li key={s.title} className="relative">
              <StepDot n={i + 1} />
              <h2 className="text-3xl font-extrabold">{s.title}</h2>
              <p className="mt-1 text-lg text-body">{s.line}</p>
              <div className="mt-6 grid items-start gap-8 md:grid-cols-[1.15fr_1fr]">
                <div className={i % 2 ? 'md:order-2' : ''}>
                  <Frame s={SHOTS[i]} className={SHOTS[i].phone ? 'mx-auto w-[240px]' : ''} />
                </div>
                <StageCards stage={s} />
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

/* 2 and 3: the numbered timeline on the left; on the right one screen stays put and slides to each stage's screen as
   you scroll (E's idea). 3 is the same on a dark page. */
function Sliding({ dark }: { dark?: boolean }) {
  const [stage, setStage] = useState(0)
  const refs = useRef<(HTMLLIElement | null)[]>([])
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) =>
        es.forEach(
          (e) => e.isIntersecting && setStage(Number((e.target as HTMLElement).dataset.i))
        ),
      { rootMargin: '-45% 0px -45% 0px' }
    )
    refs.current.forEach((r) => r && io.observe(r))
    return () => io.disconnect()
  }, [])
  return (
    <div className={dark ? 'bg-ink text-white' : ''}>
      <Intro dark={dark} />
      <section className="mx-auto grid max-w-[1120px] gap-12 px-5 pb-24 md:grid-cols-[1fr_1fr]">
        <ol
          className={`relative flex flex-col gap-20 border-l-4 pl-6 sm:pl-10 ${
            dark ? 'border-white/10' : 'border-royal-pale'
          }`}
        >
          {STAGES.map((s, i) => (
            <li
              key={s.title}
              data-i={i}
              ref={(el) => {
                refs.current[i] = el
              }}
              className={`relative transition-opacity duration-300 ${stage === i ? '' : 'md:opacity-45'}`}
            >
              <StepDot n={i + 1} dark={dark} />
              <h2 className="text-3xl font-extrabold">{s.title}</h2>
              <p className={`mt-1 text-lg ${dark ? 'text-white/75' : 'text-body'}`}>{s.line}</p>
              <div className="mt-6 md:hidden">
                <Frame s={SHOTS[i]} className={SHOTS[i].phone ? 'mx-auto w-[240px]' : ''} />
              </div>
              <div className="mt-6">
                <StageCards stage={s} dark={dark} />
              </div>
            </li>
          ))}
        </ol>
        <div className="hidden md:block">
          <div className="sticky top-24 flex h-[680px] items-center justify-center overflow-hidden">
            {SHOTS.map((sh, i) => (
              <div
                key={sh.src}
                aria-hidden={stage !== i}
                className={`absolute inset-x-0 flex justify-center transition-all duration-500 ease-out ${
                  stage === i
                    ? 'translate-y-0 opacity-100'
                    : i < stage
                      ? '-translate-y-24 opacity-0'
                      : 'translate-y-24 opacity-0'
                }`}
              >
                <Frame s={sh} className={sh.phone ? 'w-[300px]' : 'w-full'} />
              </div>
            ))}
            <div className="absolute bottom-2 flex gap-2">
              {SHOTS.map((sh, i) => (
                <span
                  key={sh.src}
                  className={`h-2 rounded-full transition-all ${
                    stage === i
                      ? `w-6 ${dark ? 'bg-marigold' : 'bg-royal'}`
                      : `w-2 ${dark ? 'bg-white/30' : 'bg-line'}`
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}

export const Layout2 = () => <Sliding />
export const Layout3 = () => <Sliding dark />

/* Review only: the pill at the bottom left that flips between the three layouts. */
export function ReviewSwitch({ current }: { current: string }) {
  return (
    <nav className="fixed bottom-4 left-4 z-50 flex gap-1 rounded-full bg-ink p-1 text-sm font-bold text-white shadow-xl ring-1 ring-white/30">
      {['1', '2', '3'].map((k) => (
        <a
          key={k}
          href={`?layout=${k}`}
          className={`grid min-h-[44px] min-w-[44px] place-items-center rounded-full px-3 ${
            current === k ? 'bg-marigold text-ink' : ''
          }`}
        >
          {k}
        </a>
      ))}
    </nav>
  )
}
