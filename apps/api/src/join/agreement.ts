import { createHash } from 'node:crypto'
import type {
  AgreementPreview,
  BalanceAdjustment,
  GuestTerms,
  JoinMode,
  Payment,
  PlannedPayment,
  RefundPolicy,
  TermsPart,
} from '../trips/trip-types'
import { AGREEMENT_SIGNER, AGREEMENT_TRAVELER, paymentPlan } from '../trips/trip-types'

/**
 * Travel HQ's trip agreement: one fixed template, filled from the trip's own facts. Organizers cannot edit it (owner's
 * decision, 2026-10-21); they pick a refund policy from presets this file words (owner's decision, 2026-10-26). Travel
 * HQ supplies the form but is not a party: every term reads as the organizer's (owner's decision, 2026-10-28). Change
 * the wording only with a new TEMPLATE_VERSION, and only after a lawyer has reviewed it: this version has not been reviewed. A guest's signature keeps the text exactly as they saw it, so changing the
 * template never changes what anyone already signed.
 */
export const TEMPLATE_VERSION = '2026-11-28'

/** The trip facts the agreement quotes. A trip row and the public trip both have them. */
export interface AgreementFacts {
  name: string
  destination: string
  startDate: string
  endDate: string
  organizerName: string
  /**
   * Who the agreement is with: everyone who runs the trip, by the name and email they signed in with
   * (TripsService.organizerContacts); none on sample trips, which fall back to organizerName.
   */
  organizers?: { name: string; email: string }[]
  costPerPersonCents: number
  installmentCount: number
  /** Each installment's amount and due date, as the trip editor set them (paymentPlan). */
  paymentPlan: PlannedPayment[]
  joinMode: string
  refundPolicy: string
  /** The organizer giving this spot as a gift (issue #124), by first name; the agreement then says so. */
  giftFrom?: string | null
}

/** 120000 → "$1,200"; 120050 → "$1,200.50" (as the web app's money()). */
export function money(cents: number): string {
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  })
}

/** The first installment: the price split evenly, with any odd cents on the last one. */
export function firstInstallmentCents(priceCents: number, installmentCount: number): number {
  return installmentCount <= 1 ? priceCents : Math.floor(priceCents / installmentCount)
}

/**
 * How the agreement calls the people it is with. One organizer: their first name from sign-in ("Chris"). Several:
 * "the organizers", with plural verbs. Never the trip page's "Hosted by" text, which need not name an organizer at all
 * (a trip run from one account for a friend once read "Chris Howard ("Derrell", …)"); a trip with nobody on it (the
 * sample trips) uses it, as it has no one else to name.
 */
export interface Who {
  /** "Chris" or "the organizers", inside a sentence. */
  o: string
  /** The same, starting a sentence. */
  O: string
  /** "Chris's" or "the organizers'". */
  poss: string
  /** The verb that goes with them: v('accepts', 'accept'). */
  v: (one: string, many: string) => string
  /** "Chris Avery (chris@example.com)", or each of them: "A (a), B (b) and C (c)". */
  party: string
  /** For the title: "Chris", or "Derrell and Chris". */
  short: string
  many: boolean
}

const andList = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`

export function organizerWords(trip: Pick<AgreementFacts, 'organizerName' | 'organizers'>): Who {
  const people = (trip.organizers ?? [])
    .map((p) => ({ name: p.name.trim(), email: p.email.trim() }))
    .map((p) => ({ ...p, name: p.name === p.email ? '' : p.name }))
  const many = people.length > 1
  const v = (one: string, plural: string) => (many ? plural : one)
  const first = (p: { name: string }) => p.name.split(/\s+/)[0] || 'the organizer'
  const named = (p: { name: string; email: string }) =>
    p.name && p.email ? `${p.name} (${p.email})` : p.name || p.email
  if (many) {
    return {
      o: 'the organizers',
      O: 'The organizers',
      poss: "the organizers'",
      v,
      party: andList(people.map(named)),
      short: andList(people.map(first)),
      many,
    }
  }
  const o = people.length ? first(people[0]) : trip.organizerName.trim()
  const cap = o.charAt(0).toUpperCase() + o.slice(1)
  return {
    o,
    O: cap,
    poss: `${o}'s`,
    v,
    party: (people.length && named(people[0])) || o,
    short: o,
    many,
  }
}

/** What happens when a guest drops out, under the refund policy the organizer picked. */
function dropOutTerms(w: Who, refundPolicy: string, firstPayment: string): string {
  const fills = `${w.o} ${w.v('fills', 'fill')} your spot`
  return (refundPolicy as RefundPolicy) === 'first_payment_kept'
    ? `If you drop out after you're accepted, your deposit, the first payment (${firstPayment}), isn't refunded. ` +
        `Money you paid after it comes back only if ${fills}, and only as much as that person ` +
        `pays for it.`
    : `If you drop out after you're accepted, money you paid comes back only if ${fills}, and ` +
        `only as much as that person pays for it.`
}

/** The refund a guest is owed when they don't get a spot, which depends on how the trip lets guests in. */
function notAcceptedTerms(w: Who, joinMode: string): string {
  const { o, v } = w
  return joinMode === 'accept_first'
    ? `You pay nothing until ${o} ${v('accepts', 'accept')} you. If ${o} ${v('turns', 'turn')} you down after you ` +
        `paid anything, ${o} ${v('refunds', 'refund')} it in full.`
    : `If ${o} ${v('does', 'do')} not accept you, or the trip is full by the time your payment is confirmed, ` +
        `${o} ${v('refunds', 'refund')} everything you paid, in full.`
}

const removedTerms = ({ o, v }: Who) =>
  `If ${o} ${v('removes', 'remove')} you from the trip, ${o} ${v('refunds', 'refund')} everything you paid.`

/**
 * The refund terms. The drop-out rule is the organizer's pick (the trip's refund policy); the rest every trip on
 * Travel HQ has, and organizers accept them in the Organizer Terms. Turning a paid guest down needs the organizer to say
 * they sent this refund. `firstCents` is the first payment the guest's plan asks for.
 */
export function refundTerms(
  w: Who,
  joinMode: string,
  refundPolicy: string,
  firstCents: number
): string {
  return (
    `${w.O} chose this for the trip: ${dropOutTerms(w, refundPolicy, money(firstCents))} Every trip ` +
    `run on Travel HQ also has these terms, and ${w.o} agreed to them: ` +
    `${notAcceptedTerms(w, joinMode)} ${removedTerms(w)}`
  )
}

function spotTerms(w: Who, joinMode: JoinMode): string {
  const { o, v } = w
  if (joinMode === 'first_come')
    return (
      `Spots go first come, first served, in the order ${o} ${v('confirms', 'confirm')} payments arrived. ` +
      `Signing and paying does not hold a spot until ${o} ${v('confirms', 'confirm')} your payment.`
    )
  if (joinMode === 'pay_first')
    return (
      `Signing and paying does not guarantee a spot: ${o} ${v('accepts', 'accept')} who comes, once your ` +
      `payment arrives.`
    )
  return (
    `Signing does not guarantee a spot: ${o} ${v('accepts', 'accept')} who comes. Once ${o} ` +
    `${v('accepts', 'accept')} you, you pay the first installment the way ${w.poss} payment instructions say.`
  )
}

/**
 * "paid in one payment of $1,200, due by 2027-11-01", or "paid in 3 installments: $400 due by 2027-11-01, $400 due by
 * 2028-01-01 and $400 due by 2028-03-01" (without "due by" when the trip has no dates).
 */
function planText(plan: PlannedPayment[]): string {
  const one = (p: PlannedPayment) => `${money(p.amountCents)}${p.dueOn ? ` due by ${p.dueOn}` : ''}`
  if (plan.length <= 1)
    return `paid in one payment of ${one(plan[0] ?? { dueOn: null, amountCents: 0 })}`
  const lines = plan.map(one)
  return `paid in ${plan.length} installments: ${lines.slice(0, -1).join(', ')} and ${lines.at(-1)}`
}

/** The words that differ from trip to trip; the rest of the agreement is the same for every trip. */
interface Fill {
  /** Who the agreement is with, and how it calls them. */
  w: Who
  name: string
  /** What the opening adds when someone signs for a traveler they look after; '' otherwise. */
  onBehalf: string
  /** "MV Beach House 2027, Martha's Vineyard, MA, from 2027-06-18 to 2027-06-21" */
  trip: string
  /** "$1,200 per person, paid in 3 installments, the first of $400" */
  price: string
  spot: string
  refunds: string
  /** Who gives the spot as a gift (issue #124), by first name; null when the guest pays for it. */
  gift: string | null
}

/** Section 2 when the spot is a gift (issue #124): the giver covers the price, so the guest owes nothing toward it. */
const giftPriceTerms = (price: string, giver: string, { o, O, v }: Who) =>
  `${price}. ${giver} is giving you this spot as a gift and covers this price for you, so you owe nothing toward ` +
  `it. ${O} can't raise your price after you sign. If you later choose something that costs extra and ${o} ` +
  `${v('adds', 'add')} it to your balance, that part is yours to pay, the way ${o} ${v('tells', 'tell')} you.`

/** Section 3 when the spot is a gift: the gift held it, so signing takes it. */
const giftSpotTerms = (giver: string) =>
  `${giver}'s gift holds your spot for you: you're accepted as soon as you sign.`

/** The opening's words when someone signs for a traveler they look after (fillAgreementNames fills the names in). */
const ON_BEHALF =
  `${AGREEMENT_SIGNER} signs it on behalf of ${AGREEMENT_TRAVELER}, the traveler, and takes on everything it asks ` +
  `of ${AGREEMENT_TRAVELER}, including paying for their spot. Where it says "you", it means ${AGREEMENT_TRAVELER}, ` +
  `with ${AGREEMENT_SIGNER} acting for them. `

/** The agreement's sections, each a heading and its text, filled in. */
function sections(f: Fill): { heading: string; body: string }[] {
  const { o, O, poss, v } = f.w
  const opening = f.w.many
    ? `This agreement is between you, the guest, and ${f.w.party}, who organize ${f.name} ("the organizers"). ` +
      `${f.onBehalf}Every promise in it is the organizers'.`
    : `This agreement is between you, the guest, and ${f.w.party}, who organizes ${f.name}. ${f.onBehalf}` +
      `Every promise in it is ${poss}.`
  return [
    {
      heading: '',
      body:
        `${opening} Travel HQ supplies this standard form and the app the trip runs on, and nothing more: it is ` +
        `not a party to this agreement, does not plan, book or sell the trip, never holds, moves or refunds your ` +
        `money, and is not responsible for what ${o} ${v('promises', 'promise')} here or ${v('does', 'do')} or ` +
        `${v("doesn't", "don't")} deliver. If something goes wrong, you and ${o} settle it between you.`,
    },
    {
      heading: '1. The trip',
      body: `${f.trip}. ${O} can change the trip's details; section 5 says what happens if ${o} ${v('does', 'do')}.`,
    },
    {
      heading: '2. Your price',
      body: f.gift
        ? giftPriceTerms(f.price, f.gift, f.w)
        : `${f.price}. You pay ${o} directly, the way ${poss} payment instructions say. ${O} can't raise your price ` +
          `after you sign. Travel HQ keeps a record of the payments you and ${o} report; when ${o} ` +
          `${v('confirms', 'confirm')} a payment there, that is ${poss} receipt, not Travel HQ's.`,
    },
    { heading: '3. Your spot', body: f.gift ? giftSpotTerms(f.gift) : f.spot },
    { heading: `4. ${poss.charAt(0).toUpperCase() + poss.slice(1)} refund terms`, body: f.refunds },
    {
      heading: '5. If the trip changes or is cancelled',
      body:
        `If ${o} ${v('changes', 'change')} the trip's dates or destination after you sign, ${o} ` +
        `${v('tells', 'tell')} you. If you can't make the new plan, or ${o} ${v('cancels', 'cancel')} the trip, ` +
        `${o} ${v('refunds', 'refund')} what you paid, less any money ${o} already spent on the trip and can't ` +
        `get back; ${o} ${v('shows', 'show')} you what that was.`,
    },
    {
      heading: '6. Signing',
      body:
        `You're signing electronically: your typed name and ticking "I agree" are your signature. You can ask ${o} ` +
        `for a paper copy instead. Travel HQ keeps a copy of what you signed, and you and ${o} can see it any time.`,
    },
  ]
}

/**
 * The agreement for a trip as it stands now, as plain text with blank lines between sections. Every promise in it is
 * worded as the organizer's: Travel HQ supplies the form and is not a party (owner's decision, 2026-10-28).
 * `onBehalf`: as someone signs it for a traveler they look after (a child, a roommate), which the opening says once,
 * naming both of them (fillAgreementNames fills the names in).
 */
export function agreementText(trip: AgreementFacts, onBehalf = false): string {
  const w = organizerWords(trip)
  const first = trip.paymentPlan[0]?.amountCents ?? trip.costPerPersonCents
  const plan = planText(trip.paymentPlan)
  const fill: Fill = {
    w,
    name: trip.name,
    onBehalf: onBehalf ? ON_BEHALF : '',
    trip: `${trip.name}, ${trip.destination}, from ${trip.startDate} to ${trip.endDate}`,
    price: `${money(trip.costPerPersonCents)} per person, ${plan}`,
    spot: spotTerms(w, trip.joinMode as JoinMode),
    refunds: refundTerms(w, trip.joinMode, trip.refundPolicy, first),
    gift: trip.giftFrom?.trim() || null,
  }
  return [
    `Trip agreement between you and ${w.short}`,
    ...sections(fill).map((s) => (s.heading ? `${s.heading}\n${s.body}` : s.body)),
  ].join('\n\n')
}

/** How each of a trip's settings reads in the agreement, as the trip editor names the choices. */
const JOIN_MODE_LABELS: Record<JoinMode, string> = {
  accept_first: 'You accept each guest, then they pay',
  pay_first: 'Guests pay, then you accept',
  first_come: 'First come, first served',
}
const REFUND_POLICY_LABELS: Record<RefundPolicy, string> = {
  spot_filled: 'Refund only if you fill their spot',
  first_payment_kept: 'Keep the deposit',
}

/**
 * The agreement every guest signs, with your trip's details as [placeholders] and each version a trip setting
 * chooses between: the Organizer Terms' addendum (owner's decision, 2026-10-29), so organizers know what they agree to
 * with each guest. Built from the same sections as agreementText, so the two can't drift apart.
 */
export function agreementTemplate(): { heading: string; body: string; parts: TermsPart[] }[] {
  const o: Who = {
    o: '[organizer]',
    O: '[organizer]',
    poss: "[organizer]'s",
    v: (one) => one,
    party: '[your full name] ([your email])',
    short: '[organizer]',
    many: false,
  }
  const modes = Object.keys(JOIN_MODE_LABELS) as JoinMode[]
  const policies = Object.keys(REFUND_POLICY_LABELS) as RefundPolicy[]
  // One version per wording; trip settings that read the same are named together.
  const versions = <K extends string>(
    keys: K[],
    label: (k: K) => string,
    text: (k: K) => string
  ) => {
    const lines = new Map<string, K[]>()
    for (const k of keys) lines.set(text(k), [...(lines.get(text(k)) ?? []), k])
    return [...lines].map(([t, ks]) => ({ label: ks.map(label).join(' or '), text: t }))
  }
  const note = (text: string, vs: { label?: string; text: string }[]): TermsPart => ({
    kind: 'note',
    text,
    versions: vs,
  })
  const parts: Record<string, TermsPart[]> = {
    '3. Your spot': [
      note(
        'It depends on how your trip lets guests in:',
        versions(
          modes,
          (m) => JOIN_MODE_LABELS[m],
          (m) => spotTerms(o, m)
        )
      ),
    ],
    "4. [organizer]'s refund terms": [
      note(
        'The refund terms you pick for the trip:',
        versions(
          policies,
          (p) => REFUND_POLICY_LABELS[p],
          (p) => dropOutTerms(o, p, '[deposit]')
        )
      ),
      note(
        'On every trip, depending on how it lets guests in:',
        versions(
          modes,
          (m) => JOIN_MODE_LABELS[m],
          (m) => notAcceptedTerms(o, m)
        )
      ),
      note('On every trip:', [{ text: removedTerms(o) }]),
    ],
  }
  const signer = (text: string) =>
    text.replaceAll(AGREEMENT_SIGNER, '[signer]').replaceAll(AGREEMENT_TRAVELER, '[traveler]')
  const giver = '[organizer giving the gift]'
  const gifted: Record<string, string> = {
    '2. Your price': giftPriceTerms('[price] per person', giver, o),
    '3. Your spot': giftSpotTerms(giver),
  }
  const added: Record<string, TermsPart> = {
    '': note(
      'When someone signs for a traveler they look after, it adds after its first sentence:',
      [{ text: signer(ON_BEHALF).trim() }]
    ),
    ...Object.fromEntries(
      Object.entries(gifted).map(([h, t]) => [
        h,
        note('When an organizer gives the spot as a gift, it reads:', [{ text: t }]),
      ])
    ),
  }
  const sectionsOf = sections({
    w: o,
    name: '[trip name]',
    onBehalf: '',
    trip: '[trip name], [destination], from [start date] to [end date]',
    price: '[price] per person, paid as your payment plan says',
    gift: null,
    spot: '',
    refunds: '',
  })
  return sectionsOf.map((s) => {
    const own: TermsPart[] = parts[s.heading] ?? [{ kind: 'text', text: s.body }]
    const all = added[s.heading] ? [...own, added[s.heading]] : own
    return { heading: s.heading, body: all.map(partText).join('\n'), parts: all }
  })
}

/** A part as plain text: a note, then each version it introduces in quotes, named by the setting that picks it. */
function partText(p: TermsPart): string {
  if (p.kind === 'text') return p.text
  if (p.versions.length === 1 && !p.versions[0].label) return `${p.text} "${p.versions[0].text}"`
  return [p.text, ...p.versions.map((v) => `- ${v.label}: "${v.text}"`)].join('\n')
}

export const hashOf = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex')

export function agreementPreview(trip: AgreementFacts, onBehalf = false): AgreementPreview {
  const text = agreementText(trip, onBehalf)
  return { text, textHash: hashOf(text), templateVersion: TEMPLATE_VERSION }
}

/**
 * The terms a signature saved, with the balance worked out from them, the organizer's adjustments that still count
 * (issue #17) and the payments the organizer confirmed. The signed price itself never changes.
 */
/**
 * The terms of an organizer going on their own trip (issue #53), who signs no agreement. Their price is their share
 * (organizerPartOf: their room's price on a trip priced by room, else what they put in), and what they put in themselves
 * (issue #65) counts as paid, so they never owe themselves and can show more paid than their share. Past that, what
 * they owe is the charges an organizer adds, less what they logged as paid.
 */
export function organizerTerms(
  trip: { startDate: string; endDate: string },
  payments: Parameters<typeof termsOf>[1],
  adjustments: Parameters<typeof termsOf>[2] = [],
  ownPartCents = 0,
  shareCents = ownPartCents
): GuestTerms {
  const terms = termsOf(
    {
      priceCents: shareCents,
      installmentCount: 1,
      startDate: trip.startDate,
      endDate: trip.endDate,
      refundTerms: '',
    },
    payments,
    adjustments
  )
  return {
    ...terms,
    firstInstallmentCents: Math.max(0, terms.firstInstallmentCents - ownPartCents),
    paidCents: terms.paidCents + ownPartCents,
    balanceCents: terms.balanceCents - ownPartCents,
  }
}

export function termsOf(
  sig: {
    priceCents: number
    installmentCount: number
    startDate: string
    endDate: string
    refundTerms: string
    /** The plan as signed (PlannedPayment[]); [] on agreements from before plans had dates. */
    schedule?: unknown
  },
  payments: Pick<Payment, 'status' | 'guestPaymentAmount' | 'receivedPaymentAmount'>[],
  adjustments: (Pick<BalanceAdjustment, 'kind' | 'amountCents' | 'removedAt'> & {
    addOnId?: string | null
  })[] = []
): GuestTerms {
  const signed = Array.isArray(sig.schedule) ? (sig.schedule as PlannedPayment[]) : []
  // Agreements from before plans had dates kept no schedule: theirs is the even split, with no dates.
  const schedule = signed.length
    ? signed
    : paymentPlan(sig.priceCents, sig.installmentCount, null, [])
  const first = schedule[0].amountCents
  const sum = (status: Payment['status'], amount: (p: (typeof payments)[number]) => number) =>
    payments.filter((p) => p.status === status).reduce((n, p) => n + amount(p), 0)
  const paid = sum('confirmed', (p) => p.receivedPaymentAmount ?? 0)
  const counted = adjustments.filter((a) => !a.removedAt)
  const adjusted = counted
    .filter((a) => a.kind !== 'gift')
    .reduce((n, a) => n + (a.kind === 'charge' ? a.amountCents : -a.amountCents), 0)
  // A gift covers part or all of the price (issue #124): off what's left to pay, but the giver's money, not a credit.
  const gift = counted.filter((a) => a.kind === 'gift').reduce((n, a) => n + a.amountCents, 0)
  return {
    priceCents: sig.priceCents,
    installmentCount: sig.installmentCount,
    startDate: sig.startDate,
    endDate: sig.endDate,
    refundTerms: sig.refundTerms,
    // A credit can leave less than the first installment to pay; then paying everything left holds the spot.
    firstInstallmentCents: Math.max(0, Math.min(first, sig.priceCents + adjusted - gift)),
    paidCents: paid,
    pendingCents: sum('reported', (p) => p.guestPaymentAmount),
    adjustmentCents: adjusted,
    giftCents: gift,
    addOnCents: counted
      .filter((a) => a.addOnId && a.kind === 'charge')
      .reduce((n, a) => n + a.amountCents, 0),
    balanceCents: sig.priceCents + adjusted - gift - paid,
    schedule,
  }
}
