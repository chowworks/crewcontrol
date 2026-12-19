// The /features page body (owner's pick, 2026-12-19): the numbered timeline, each step's visual on the right of its
// Free and Paid extras cards.
import {
  BedDouble,
  Bell,
  BellRing,
  Building2,
  CalendarClock,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  Copy,
  FileSignature,
  Gift,
  Heart,
  Hourglass,
  Image,
  LayoutGrid,
  LayoutList,
  Link2,
  ListChecks,
  Lock,
  Mail,
  Megaphone,
  MessageCircleQuestion,
  PackagePlus,
  PiggyBank,
  Rocket,
  Share2,
  Smartphone,
  Sparkles,
  Split,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { ComponentType } from 'react'
import { BookkeepingVisual, BuildTripWithPage, InviteVisual } from '@/components/FeatureVisuals'

type Feature = { name: string; line: string; icon: LucideIcon; paid?: boolean }
type Stage = { title: string; line: string; features: Feature[] }

// The four steps, their features and lines (owner's review, 2026-12-19). Free first, paid extras marked.
const STAGES: Stage[] = [
  {
    title: 'Build your trip',
    line: 'Ready in minutes. Make it yours.',
    features: [
      {
        name: 'Photos and highlights',
        line: 'Your cover, your pictures, what makes it special.',
        icon: Image,
      },
      {
        name: 'Day-by-day itinerary',
        line: 'Times, plans and photos for every day.',
        icon: CalendarDays,
      },
      {
        name: 'Rooms with their own prices',
        line: 'Guests pick the room they want.',
        icon: BedDouble,
      },
      {
        name: 'Your own sections',
        line: 'Getting there, where we meet, anything.',
        icon: LayoutList,
      },
      {
        name: 'Key dates and Trip Q&A',
        line: 'Answers before anyone asks.',
        icon: MessageCircleQuestion,
      },
      {
        name: 'Ready-to-publish check',
        line: 'We spot what guests would notice first.',
        icon: Rocket,
      },
      { name: 'Copy a trip', line: "Run last year's trip again in a minute.", icon: Copy },
      {
        name: 'Room planner',
        line: 'Drag your crew into beds and share the plan.',
        icon: LayoutGrid,
        paid: true,
      },
    ],
  },
  {
    title: 'Invite your crew',
    line: 'One link. They sign up, you control who’s in.',
    features: [
      { name: 'One link to share', line: 'Drop it in the group chat.', icon: Link2 },
      {
        name: 'Flyer, Instagram Story and Post',
        line: 'Pictures made from your trip, ready to post.',
        icon: Share2,
      },
      { name: 'Save the date', line: 'An Interested list before you open sign-ups.', icon: Heart },
      {
        name: 'Sign-up with the trip agreement',
        line: 'Everyone signs the terms as they join.',
        icon: FileSignature,
      },
      {
        name: 'You pick who’s in',
        line: 'Accept first, pay first, or first come.',
        icon: ListChecks,
      },
      {
        name: 'Waitlist and a closing date',
        line: 'Spots refill in order. Sign-ups stop on time.',
        icon: Hourglass,
      },
      {
        name: 'Your people',
        line: 'Invite past travelers to the next trip.',
        icon: UserPlus,
        paid: true,
      },
      { name: 'Gift a spot', line: 'Cover a friend, surprise or not.', icon: Gift, paid: true },
      {
        name: 'Trip Guest Questionnaire',
        line: 'Sizes, allergies, flights: asked once.',
        icon: ClipboardList,
        paid: true,
      },
    ],
  },
  {
    title: 'Get paid. We do the bookkeeping.',
    line: 'Your crew pays you directly. We keep the books.',
    features: [
      { name: 'Payment plans', line: 'A deposit, then installments.', icon: CalendarClock },
      {
        name: 'Zelle, Cash App, Venmo, cash',
        line: 'Whatever your crew already uses.',
        icon: Wallet,
      },
      {
        name: 'They tap “I’ve paid”, you confirm',
        line: 'Every balance stays current.',
        icon: CircleCheck,
      },
      {
        name: 'Forwarded receipts',
        line: 'Guests forward their Zelle email. It’s recorded for them.',
        icon: Mail,
      },
      {
        name: 'Reminders and late nudges',
        line: 'Due-day and late reminders go out for you.',
        icon: Bell,
      },
      {
        name: 'Trip Financials',
        line: 'What came in, what’s left, spreadsheet downloads.',
        icon: PiggyBank,
      },
      {
        name: 'Vendor due dates',
        line: 'A heads-up before the villa’s next payment.',
        icon: Building2,
      },
      {
        name: 'Trip add-ons',
        line: 'Excursions and upgrades, on the right balance.',
        icon: PackagePlus,
        paid: true,
      },
      {
        name: 'Payments paid a different way',
        line: 'Payment 2 goes to the resort? Covered.',
        icon: Split,
        paid: true,
      },
    ],
  },
  {
    title: 'Keep everyone in the loop',
    line: 'Every question, answered before anyone asks.',
    features: [
      {
        name: 'Itinerary on every phone',
        line: 'The plan for each day, always current.',
        icon: CalendarDays,
      },
      {
        name: 'Announcements',
        line: 'One update to the whole crew, by email too.',
        icon: Megaphone,
      },
      {
        name: 'Key date reminders',
        line: '“Send your flight details” goes out for you.',
        icon: BellRing,
      },
      { name: 'Who’s going', line: 'First names on the page, if you want.', icon: Users },
      { name: 'Co-organizers', line: 'Run it with a friend.', icon: Users },
      {
        name: 'Mobile app shortcut',
        line: 'A red count of your Actions on your phone.',
        icon: Smartphone,
        paid: true,
      },
      {
        name: 'Organizer-only dates',
        line: 'Your own to-dos, out of guests’ sight.',
        icon: Lock,
        paid: true,
      },
      {
        name: 'Gift notes',
        line: 'The crew writes notes for the guest of honor.',
        icon: Gift,
        paid: true,
      },
    ],
  },
]

type Shot = { src?: string; phone?: boolean; alt: string; Visual?: ComponentType }
// One picture per step: two animations and two screens from the fictional Tulum sample trip.
const SHOTS: Shot[] = [
  { Visual: BuildTripWithPage, alt: 'A trip page filling in, beside the finished page' },
  { Visual: InviteVisual, alt: 'The trip link in a group chat, then the guest list' },
  { Visual: BookkeepingVisual, alt: 'A payment landing in Trip Financials' },
  { src: '/features/itinerary-phone.webp', phone: true, alt: 'The itinerary on a phone' },
]

function Frame({ s, className = '' }: { s: Shot; className?: string }) {
  if (s.Visual)
    return (
      <div className={s.phone ? '' : `w-full ${className}`}>
        <s.Visual />
      </div>
    )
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

function Intro() {
  return (
    <section className="mx-auto max-w-[1120px] px-5 pb-8 pt-12">
      <h1 className="text-4xl font-extrabold sm:text-5xl">
        How it works. <span className="text-royal">Four steps. Zero fees.</span>
      </h1>
      <p className="mt-3 max-w-[640px] text-lg text-body">
        Everything you need to run a trip is free, start to finish. Want more? Add the paid extras.
      </p>
    </section>
  )
}

function Row({ f, onInk }: { f: Feature; onInk?: boolean }) {
  return (
    <li className="flex items-start gap-3">
      <span
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
          f.paid ? 'bg-marigold text-ink' : 'bg-royal-pale text-royal'
        }`}
      >
        <f.icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <span>
        <span className="font-semibold">{f.name}</span>
        <span className={`block text-sm ${onInk ? 'text-white/70' : 'text-body'}`}>{f.line}</span>
      </span>
    </li>
  )
}

/* The Free card and the Paid extras card of one stage (the part of C the owner liked). */
function StageCards({ stage }: { stage: Stage }) {
  const free = stage.features.filter((f) => !f.paid)
  const paid = stage.features.filter((f) => f.paid)
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl bg-white p-5 shadow-card">
        <span className="text-sm font-semibold uppercase tracking-wider text-royal">Free</span>
        <ul className="mt-3 flex flex-col gap-3">
          {free.map((f) => (
            <Row key={f.name} f={f} />
          ))}
        </ul>
      </div>
      <div className="rounded-2xl bg-ink p-5 text-white">
        <span className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wider text-marigold">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Paid extras
        </span>
        <ul className="mt-3 flex flex-col gap-3">
          {paid.map((f) => (
            <Row key={f.name} f={f} onInk />
          ))}
        </ul>
      </div>
    </div>
  )
}

function StepDot({ n }: { n: number }) {
  return (
    <span
      className={`absolute -left-[46px] top-1 grid h-10 w-10 place-items-center rounded-full font-display font-extrabold sm:-left-[62px] bg-royal text-white`}
    >
      {n}
    </span>
  )
}

export function FeaturesTimeline() {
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
              <div className="mt-6 grid items-start gap-8 md:grid-cols-[1fr_1.15fr]">
                <div className="md:order-2">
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
