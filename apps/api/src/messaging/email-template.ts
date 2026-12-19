import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Handlebars from 'handlebars'
import { richTextEmailHtml } from './rich-text-email'

/**
 * Emails Travel HQ sends, written by an admin as HTML with variables ({{trip.name}}, {{#each trip.keyDates}}…) and
 * rendered here. Every variable is HTML-escaped, so a guest's name or a trip's description can never add markup to
 * an email; {{{triple braces}}} are refused for the same reason. Only the variables below exist, and a template that
 * uses any other one, or a helper other than if, unless and each, can't be saved (`checkTemplate`).
 */

/** The facts an email can use. Money is already written out ("$1,200"); dates are "Jun 12, 2027". */
export interface EmailContext {
  /** In emails to a guest: their trip, them, and how to pay. */
  trip?: {
    name: string
    destination: string
    startDate: string
    endDate: string
    /** "Jun 12 – 19, 2027" */
    dates: string
    organizerName: string
    description: string
    pricePerPerson: string
    installmentCount: number
    /** Guests pay before they're accepted (pay first, or first come, first served). */
    paysFirst: boolean
    /** The trip collects payments (issue #153); false: no price, no payments, and guests join without an agreement. */
    collectsPayments: boolean
    /** The public trip page, and the guest's join page. */
    pageLink: string
    joinLink: string
    highlights: { title: string; detail: string }[]
    keyDates: { date: string; label: string }[]
  }
  guest?: {
    firstName: string
    lastName: string
    fullName: string
    email: string
    phone: string
    /** "Signed", "Accepted" or "Turned down". */
    status: string
    accepted: boolean
    /** May pay now, as their join page decides: the default emails show payment details only then. */
    canPay: boolean
    waitlisted: boolean
    /** The room they picked, or "". */
    room: string
    /** Who signed them up, when it was someone else (a parent, a friend); "" when they signed themselves. */
    signedBy: string
    signedByFirstName: string
    /** Who gave them their spot as a gift (issue #124), by first name; "" when nobody did. */
    giftFrom: string
  }
  /** Always there for a guest who signed; an email shows them only when it means to (guest.canPay). */
  paymentDetails?: {
    /** The ways to pay the payment they pay next (issue #154): all of them on a trip that never splits. */
    methods: { name: string; handle: string; note: string }[]
    /** Just one way to pay, so the wording can say "this way" rather than "one of these ways". */
    oneMethod: boolean
    /** Every payment goes to the organizer the same ways, so the wording can say "send Kendra". */
    toOrganizer: boolean
    /** The payment they pay next, by number from 1. */
    nextPayment: number
    instructions: string
    /** Where to forward a payment receipt (the trip's receipts address), or "" when the trip has none. */
    receiptsEmail: string
    /** Which email to forward there, from the trip's ways to pay ("Cash App email", "payment email"). */
    receiptToForward: string
    price: string
    adjustments: string
    /** What a gift covers of their price (issue #124), like "$1,200"; "" when none. */
    gift: string
    total: string
    firstPayment: string
    /** The first payment's due date ("Nov 6, 2026"), or "" when it has none. */
    firstDue: string
    /** Each payment of their plan: its due date ("" when none), amount, and where it goes when payments split. */
    plan: { date: string; amount: string; way: string; paidTo: string }[]
    /** The whole price in one payment, so it isn't a "first" payment. */
    onePayment: boolean
    /** Every payment has a due date. */
    datesSet: boolean
    /** The plan starts with a deposit ("Deposit first"), and whether the trip keeps it when a guest drops out. */
    deposit: boolean
    depositKept: boolean
    paid: string
    pending: string
    /** What's left after confirmed and reported payments. */
    left: string
    /** What's still due now to hold the spot; "$0" once covered. */
    dueNow: string
    installmentCount: number
  }
  /** In a reminder: the key date it's about, and for a payment, what's owed by then. */
  reminder?: {
    label: string
    /** "Jun 12, 2027" */
    date: string
    /** "in 7 days", "tomorrow", "today" */
    when: string
    paymentDue: boolean
    /** What the guest owes by the date, after what they paid or reported ("$400"); "" unless a payment is due. */
    amountDue: string
    /** In a late nudge (issue #170): how long ago the date was ("1 day", "7 days"); "" otherwise. */
    late?: string
  }
  /**
   * A reminder's "Stop updates for this trip" link. Not a variable: when it's there the footer always shows it, so no
   * template can drop it.
   */
  stopLink?: string
  /** In the email to a guest whose payment the organizer marked not received: which payment, and why if they said. */
  payment?: {
    /** What the guest said they sent ("$400"). */
    amount: string
    /** "Nov 3, 2026", the day they said they sent it. */
    sentOn: string
    /** How, by name only ("Zelle"). */
    method: string
    /** Why it didn't arrive, in the organizer's words; "" when they gave none. */
    reason: string
  }
  /**
   * In the email to a guest who dropped out (owner's decision, 2026-12-06): what they paid, what the organizer kept and
   * what they sent back, as the organizer saw it. A gifted spot says nothing about money.
   */
  dropOut?: {
    paid: string
    kept: string
    refund: string
    gifted: boolean
  }
  /** In an announcement (issue #12): who posted it and what they wrote. */
  announcement?: {
    from: string
    body: string
  }
  /** A request to guests (issue #18): who sent it, its title and note, and when to answer by. Never the answers. */
  request?: {
    from: string
    title: string
    /** The organizer's note to guests; "" when they wrote none. */
    note: string
    /** "Jan 15" */
    dueDate: string
    /** How many questions it asks. */
    questionCount: number
  }
  /**
   * About a question on a trip (issue #13): to each of the trip's organizers when someone asks, and to the asker when it's answered
   * (`answer` is "" until then).
   */
  /** In the email to someone on a save the date's interest list that sign-ups are open (issue #47). */
  interest?: {
    firstName: string
    tripName: string
    /** "Jun 12 – 19, 2027" */
    dates: string
    organizerName: string
    /** The trip's join page. */
    link: string
    /** When joining closes (issue #182), "Fri, Mar 1 at 5:00 PM EST", in "Joining closes soon"; "" in the others. */
    closes?: string
  }
  /**
   * In an invite from Your people (issue #183), to someone who was on another trip the organizer runs: the trip they're
   * invited to, the one they were on, and who invites them. Its stopLink stops invites from this organizer.
   */
  peopleInvite?: {
    firstName: string
    organizerName: string
    tripName: string
    /** "Jun 12 – 19, 2027", or "" while the trip has no dates. */
    dates: string
    /** The trip page. */
    link: string
    /** A trip of the organizer's they joined (or, failing that, asked about), by name. */
    pastTripName: string
  }
  /** In a join nudge (issue #176), to someone who started joining a trip and didn't finish. */
  join?: {
    firstName: string
    tripName: string
    /** "Jun 12 – 19, 2027" */
    dates: string
    organizerName: string
    /** The trip's join page. */
    link: string
  }
  question?: {
    tripName: string
    askerName: string
    question: string
    answer: string
    /** Answered for the asker only, not on the trip page. */
    private: boolean
    /** Trip Control for the owner; the trip page for the asker. */
    link: string
  }
  /** In the email to a guest whose trip change request an organizer closed (issue #82). */
  change?: {
    tripName: string
    firstName: string
    request: string
    /** The organizer's message; "" when they gave none (only when it's done). */
    reply: string
    /** Done; otherwise not possible. */
    done: boolean
    /** The trip page. */
    link: string
  }
  /**
   * In the email to an organizer about what needs them (organizer alerts): only what's new since the last one, by
   * trip, with a sentence each ("2 payments to confirm, 1 guest to accept").
   */
  alert?: {
    firstName: string
    /** How many new things, on every trip, and whether that's one (for "thing needs" or "things need"). */
    count: number
    single: boolean
    trips: { name: string; summary: string; link: string }[]
    /** Your trips. */
    link: string
    /** The hours between alerts (System Settings), for the footer. */
    windowHours: number
  }
  /** In the email to an organizer about a key date only organizers see (issue #117), the days before it they chose. */
  organizerDate?: {
    firstName: string
    tripName: string
    /** The date's words ("Send rooming list to the villa"). */
    label: string
    /** The date, written out. */
    date: string
    /** "in 1 week", "today". */
    when: string
    /** The trip's Trip Control. */
    link: string
  }
  /** In the email to an organizer about a vendor payment coming due (issue #116): a week before, and on the day. */
  vendor?: {
    firstName: string
    tripName: string
    payee: string
    /** What it's for ("Vehicle tickets"); may be empty. */
    description: string
    amount: string
    dueDate: string
    /** "in 1 week", "today". */
    when: string
    dueToday: boolean
    /** The trip's Trip Control, where it's marked paid. */
    link: string
  }
  /** In the email to the giver and the trip's owners when someone claims a gifted spot (issue #124). */
  giftClaimed?: {
    firstName: string
    /** The person it was for, by the name they signed up with. */
    guestName: string
    /** Who gave it, by first name. */
    giverName: string
    tripName: string
    /** The trip's Trip Control. */
    link: string
  }
  /** In the email to the trip's owners when a guest adds an add-on after signing (issue #14). */
  addOn?: {
    firstName: string
    /** Who added it, by the name they signed up with. */
    guestName: string
    /** The add-on's name ("Boat day"). */
    name: string
    /** Its price, written out ("$85"). */
    price: string
    tripName: string
    /** The trip's Trip Control. */
    link: string
  }
  /** In the email to an organizer whose help question the admin answered (issue #66). */
  help?: {
    firstName: string
    question: string
    answer: string
    /** Your trips, where the Help button is. */
    link: string
  }
  /** In the email to an organizer someone shared an itinerary with (issue #174): what, by whom, and how to open it. */
  itinerary?: {
    sharerName: string
    title: string
    /** "5 days" */
    days: string
    /** A managed copy: read-only for them, and it follows the sharer's changes. */
    managed: boolean
    /** The email it was shared to: someone without an account signs up with it to see it. */
    email: string
    /** They already have a Travel HQ account, so the link opens Your itineraries rather than sign-up. */
    signedUp: boolean
    link: string
  }
  /** In the contact form's email to Travel HQ support: who wrote, about what, and their message. */
  contact?: {
    name: string
    email: string
    topic: string
    message: string
  }
  /** In the email to someone added to help run a trip (issue #12): the trip, who added them, and how to get in. */
  invite?: {
    tripName: string
    destination: string
    /** "Jun 12 – 19, 2027" */
    dates: string
    inviterName: string
    /** "organizer" or "owner". */
    role: string
    isOwner: boolean
    /** The email they were added with: someone without an account signs up with it to get in. */
    email: string
    /** They already have a Travel HQ account, so the link opens the trip's Control panel rather than sign-up. */
    signedUp: boolean
    link: string
  }
  /**
   * In the email to each guest who signed, when an owner deletes their trip (issue #2): their own record to keep, since
   * Travel HQ erases the trip on `eraseDate`.
   */
  deletion?: {
    /** "Nov 29, 2026" */
    eraseDate: string
    /** The agreement exactly as they signed it, and the name they typed. */
    agreement: string
    signedName: string
    /** "Oct 21, 2026" */
    signedOn: string
    payments: { date: string; amount: string; how: string; status: string }[]
  }
}

/** An email to a guest: always has their trip and them. */
export type GuestEmailContext = EmailContext & {
  trip: NonNullable<EmailContext['trip']>
  guest: NonNullable<EmailContext['guest']>
}

export type VariableGroup =
  | 'trip'
  | 'guest'
  | 'paymentDetails'
  | 'contact'
  | 'invite'
  | 'reminder'
  | 'payment'
  | 'announcement'
  | 'request'
  | 'question'
  | 'change'
  | 'interest'
  | 'join'
  | 'deletion'
  | 'alert'
  | 'vendor'
  | 'organizerDate'
  | 'giftClaimed'
  | 'addOn'
  | 'dropOut'
  | 'help'
  | 'itinerary'
  | 'peopleInvite'

export interface Variable {
  path: string
  label: string
  /** A list: used as {{#each path}}…{{/each}}, with these fields inside. */
  fields?: { name: string; label: string }[]
}

/** Every variable, by group: the editor lists them, and `checkTemplate` allows only these. */
export const VARIABLES: Record<VariableGroup, Variable[]> = {
  trip: [
    { path: 'trip.name', label: 'Trip name' },
    { path: 'trip.destination', label: 'Destination' },
    { path: 'trip.dates', label: 'Dates, written out' },
    { path: 'trip.startDate', label: 'First day' },
    { path: 'trip.endDate', label: 'Last day' },
    { path: 'trip.organizerName', label: 'Organizer’s name' },
    { path: 'trip.description', label: 'Description' },
    { path: 'trip.pricePerPerson', label: 'Price per person' },
    { path: 'trip.installmentCount', label: 'Number of payments' },
    { path: 'trip.pageLink', label: 'Trip page link' },
    { path: 'trip.joinLink', label: 'Guest’s join page link' },
    { path: 'trip.paysFirst', label: 'Guests pay before they’re accepted (yes or no)' },
    { path: 'trip.collectsPayments', label: 'The trip collects payments (yes or no)' },
    {
      path: 'trip.highlights',
      label: 'Highlights',
      fields: [
        { name: 'title', label: 'Title' },
        { name: 'detail', label: 'Line' },
      ],
    },
    {
      path: 'trip.keyDates',
      label: 'Key dates',
      fields: [
        { name: 'date', label: 'Date' },
        { name: 'label', label: 'What happens' },
      ],
    },
  ],
  guest: [
    { path: 'guest.firstName', label: 'First name' },
    { path: 'guest.lastName', label: 'Last name' },
    { path: 'guest.fullName', label: 'Full name' },
    { path: 'guest.email', label: 'Email' },
    { path: 'guest.phone', label: 'Phone' },
    { path: 'guest.status', label: 'Status' },
    { path: 'guest.accepted', label: 'Accepted (yes or no)' },
    { path: 'guest.canPay', label: 'Can pay now (yes or no)' },
    { path: 'guest.waitlisted', label: 'On the waitlist (yes or no)' },
    { path: 'guest.room', label: 'Room' },
    { path: 'guest.signedBy', label: 'Who signed them up (empty when they did)' },
    { path: 'guest.signedByFirstName', label: 'First name of who signed them up' },
    { path: 'guest.giftFrom', label: 'Who gave them their spot as a gift (empty when nobody did)' },
  ],
  reminder: [
    { path: 'reminder.label', label: 'What happens' },
    { path: 'reminder.date', label: 'The date' },
    { path: 'reminder.when', label: 'How soon (like “in 7 days”)' },
    { path: 'reminder.paymentDue', label: 'A payment is due (yes or no)' },
    { path: 'reminder.amountDue', label: 'Owed by the date' },
    { path: 'reminder.late', label: 'How late (like “7 days”), in a late nudge' },
  ],
  payment: [
    { path: 'payment.amount', label: 'What they said they sent' },
    { path: 'payment.sentOn', label: 'The day they said they sent it' },
    { path: 'payment.method', label: 'How they sent it' },
    { path: 'payment.reason', label: 'Why it didn’t arrive (empty when the organizer didn’t say)' },
  ],
  announcement: [
    { path: 'announcement.from', label: 'Who posted it' },
    { path: 'announcement.body', label: 'What they wrote' },
  ],
  request: [
    { path: 'request.from', label: 'Who sent it' },
    { path: 'request.title', label: 'Its title' },
    { path: 'request.note', label: 'The note to guests (empty when there is none)' },
    { path: 'request.dueDate', label: 'The date to answer by' },
    { path: 'request.questionCount', label: 'How many questions' },
  ],
  question: [
    { path: 'question.tripName', label: 'Trip name' },
    { path: 'question.askerName', label: 'Who asked' },
    { path: 'question.question', label: 'The question' },
    { path: 'question.answer', label: 'The answer (empty until answered)' },
    { path: 'question.private', label: 'Answered for them only (yes or no)' },
    {
      path: 'question.link',
      label: 'Link: Trip Control for the owner, the trip page for the asker',
    },
  ],
  change: [
    { path: 'change.tripName', label: 'Trip name' },
    { path: 'change.firstName', label: 'Their first name' },
    { path: 'change.request', label: 'The change they asked for' },
    { path: 'change.reply', label: 'The organizer’s message (may be empty when it’s done)' },
    { path: 'change.done', label: 'Done (yes), or not possible (no)' },
    { path: 'change.link', label: 'Link to the trip page' },
  ],
  interest: [
    { path: 'interest.firstName', label: 'Their first name' },
    { path: 'interest.tripName', label: 'Trip name' },
    { path: 'interest.dates', label: 'Dates, written out' },
    { path: 'interest.organizerName', label: 'Organizer’s name' },
    {
      path: 'interest.link',
      label: 'Link to the trip (the join page once sign-ups are open, the trip page before)',
    },
    { path: 'interest.closes', label: 'When joining closes (in “Joining closes soon”)' },
  ],
  peopleInvite: [
    { path: 'peopleInvite.firstName', label: 'Their first name' },
    { path: 'peopleInvite.organizerName', label: 'Organizer’s name' },
    { path: 'peopleInvite.tripName', label: 'Trip they’re invited to' },
    { path: 'peopleInvite.dates', label: 'Its dates, written out (blank without dates)' },
    { path: 'peopleInvite.link', label: 'Link to the trip page' },
    { path: 'peopleInvite.pastTripName', label: 'A trip of yours they joined or asked about' },
  ],
  join: [
    { path: 'join.firstName', label: 'Their first name' },
    { path: 'join.tripName', label: 'Trip name' },
    { path: 'join.dates', label: 'Dates, written out' },
    { path: 'join.organizerName', label: 'Organizer’s name' },
    { path: 'join.link', label: 'Link to the join page' },
  ],
  alert: [
    { path: 'alert.firstName', label: 'Organizer’s first name' },
    { path: 'alert.count', label: 'How many new things' },
    { path: 'alert.single', label: 'Just one new thing (yes or no)' },
    {
      path: 'alert.trips',
      label: 'Trips with something new',
      fields: [
        { name: 'name', label: 'Trip name' },
        { name: 'summary', label: 'What’s new, in a sentence' },
        { name: 'link', label: 'Its Trip Control link' },
      ],
    },
    { path: 'alert.link', label: 'Your trips link' },
    { path: 'alert.windowHours', label: 'Hours between these emails' },
  ],
  vendor: [
    { path: 'vendor.firstName', label: 'Organizer’s first name' },
    { path: 'vendor.tripName', label: 'Trip name' },
    { path: 'vendor.payee', label: 'Who gets paid' },
    { path: 'vendor.description', label: 'What it’s for (may be empty)' },
    { path: 'vendor.amount', label: 'Amount' },
    { path: 'vendor.dueDate', label: 'Due date, written out' },
    { path: 'vendor.when', label: 'How soon (“in 1 week”, “today”)' },
    { path: 'vendor.dueToday', label: 'Due today (yes or no)' },
    { path: 'vendor.link', label: 'Its Trip Control link' },
  ],
  organizerDate: [
    { path: 'organizerDate.firstName', label: 'Organizer’s first name' },
    { path: 'organizerDate.tripName', label: 'Trip name' },
    { path: 'organizerDate.label', label: 'What’s happening (the key date’s words)' },
    { path: 'organizerDate.date', label: 'The date, written out' },
    { path: 'organizerDate.when', label: 'How soon (“in 1 week”, “today”)' },
    { path: 'organizerDate.link', label: 'Its Trip Control link' },
  ],
  dropOut: [
    { path: 'dropOut.paid', label: 'What they paid' },
    { path: 'dropOut.kept', label: 'What the organizer kept' },
    { path: 'dropOut.refund', label: 'What the organizer sent back' },
    { path: 'dropOut.gifted', label: 'Their spot was a gift (yes or no)' },
  ],
  giftClaimed: [
    { path: 'giftClaimed.firstName', label: 'Organizer’s first name' },
    { path: 'giftClaimed.guestName', label: 'Who claimed it' },
    { path: 'giftClaimed.giverName', label: 'Who gave it' },
    { path: 'giftClaimed.tripName', label: 'Trip name' },
    { path: 'giftClaimed.link', label: 'Its Trip Control link' },
  ],
  addOn: [
    { path: 'addOn.firstName', label: 'Owner’s first name' },
    { path: 'addOn.guestName', label: 'Who added it' },
    { path: 'addOn.name', label: 'The add-on' },
    { path: 'addOn.price', label: 'Its price' },
    { path: 'addOn.tripName', label: 'Trip name' },
    { path: 'addOn.link', label: 'Its Trip Control link' },
  ],
  help: [
    { path: 'help.firstName', label: 'Organizer’s first name' },
    { path: 'help.question', label: 'What they asked' },
    { path: 'help.answer', label: 'Your answer' },
    { path: 'help.link', label: 'Your trips link' },
  ],
  itinerary: [
    { path: 'itinerary.sharerName', label: 'Who shared it' },
    { path: 'itinerary.title', label: 'The itinerary’s name' },
    { path: 'itinerary.days', label: 'How many days, written out' },
    { path: 'itinerary.managed', label: 'A managed copy (yes or no)' },
    { path: 'itinerary.email', label: 'The email it was shared to' },
    { path: 'itinerary.signedUp', label: 'Already has an account (yes or no)' },
    { path: 'itinerary.link', label: 'Link: Your itineraries, or sign-up for someone new' },
  ],
  contact: [
    { path: 'contact.name', label: 'Their name' },
    { path: 'contact.email', label: 'Their email' },
    { path: 'contact.topic', label: 'Topic' },
    { path: 'contact.message', label: 'Their message' },
  ],
  invite: [
    { path: 'invite.tripName', label: 'Trip name' },
    { path: 'invite.destination', label: 'Destination' },
    { path: 'invite.dates', label: 'Dates, written out' },
    { path: 'invite.inviterName', label: 'Who added them' },
    { path: 'invite.role', label: 'Their role (organizer or owner)' },
    { path: 'invite.isOwner', label: 'Added as an owner (yes or no)' },
    { path: 'invite.email', label: 'The email they were added with' },
    { path: 'invite.signedUp', label: 'Already has an account (yes or no)' },
    { path: 'invite.link', label: 'Link: the Control panel, or sign-up for someone new' },
  ],
  deletion: [
    { path: 'deletion.eraseDate', label: 'The day Travel HQ erases the trip' },
    { path: 'deletion.agreement', label: 'Their signed agreement, as they signed it' },
    { path: 'deletion.signedName', label: 'The name they typed to sign' },
    { path: 'deletion.signedOn', label: 'The day they signed' },
    {
      path: 'deletion.payments',
      label: 'Their payments',
      fields: [
        { name: 'date', label: 'Sent on' },
        { name: 'amount', label: 'Amount' },
        { name: 'how', label: 'How' },
        { name: 'status', label: 'Status' },
      ],
    },
  ],
  paymentDetails: [
    {
      path: 'paymentDetails.methods',
      label: 'Ways to pay',
      fields: [
        { name: 'name', label: 'Method' },
        { name: 'handle', label: 'Where to send it' },
        { name: 'note', label: 'The organizer’s note for paying this way' },
      ],
    },
    { path: 'paymentDetails.oneMethod', label: 'Only one way to pay (yes or no)' },
    {
      path: 'paymentDetails.toOrganizer',
      label: 'Every payment goes to the organizer the same ways (yes or no)',
    },
    { path: 'paymentDetails.nextPayment', label: 'The payment they pay next (1, 2, 3…)' },
    { path: 'paymentDetails.instructions', label: 'Payment note' },
    { path: 'paymentDetails.receiptsEmail', label: 'Address to forward payment receipts to' },
    {
      path: 'paymentDetails.receiptToForward',
      label: 'Which email to forward (like "Cash App email")',
    },
    { path: 'paymentDetails.price', label: 'Their price' },
    {
      path: 'paymentDetails.adjustments',
      label: 'Credits and charges (like −$50, empty when none)',
    },
    { path: 'paymentDetails.gift', label: 'What a gift covers (like $1,200, empty when none)' },
    { path: 'paymentDetails.total', label: 'Price with credits, charges and any gift' },
    {
      path: 'paymentDetails.firstPayment',
      label: 'First payment (the deposit, when there is one)',
    },
    { path: 'paymentDetails.firstDue', label: 'First payment due by (empty when no date)' },
    {
      path: 'paymentDetails.plan',
      label: 'Their payment plan',
      fields: [
        { name: 'date', label: 'Due by (empty when no date)' },
        { name: 'amount', label: 'Amount' },
        { name: 'way', label: 'Where it goes, when payments go different ways' },
        { name: 'paidTo', label: 'Who gets it, when some payments go to someone else' },
      ],
    },
    { path: 'paymentDetails.onePayment', label: 'Paid in one payment (yes or no)' },
    { path: 'paymentDetails.datesSet', label: 'Every payment has a due date (yes or no)' },
    { path: 'paymentDetails.deposit', label: 'Starts with a deposit (yes or no)' },
    { path: 'paymentDetails.depositKept', label: 'Deposit is non-refundable (yes or no)' },
    { path: 'paymentDetails.paid', label: 'Paid (confirmed)' },
    { path: 'paymentDetails.pending', label: 'Reported, not yet confirmed' },
    { path: 'paymentDetails.left', label: 'Left to pay' },
    { path: 'paymentDetails.dueNow', label: 'Due now' },
    { path: 'paymentDetails.installmentCount', label: 'Number of payments' },
  ],
}

const BLOCK_HELPERS = new Set(['if', 'unless', 'each'])

type Node = hbs.AST.Node

/**
 * The problems with a template, as the editor shows them (empty when it's fine): a variable that doesn't exist or
 * isn't allowed in this email, a helper we don't have, triple braces, or a syntax error.
 */
export function checkTemplate(source: string, groups: VariableGroup[]): string[] {
  let ast: hbs.AST.Program
  try {
    ast = Handlebars.parse(source)
  } catch (err) {
    return [`The template doesn't read: ${(err as Error).message.split('\n')[0]}`]
  }
  const allowed = new Map<string, Variable>()
  for (const g of groups) {
    // The group itself, for {{#if paymentDetails}}.
    allowed.set(g, { path: g, label: g })
    for (const v of VARIABLES[g]) allowed.set(v.path, v)
  }
  const problems = new Set<string>()

  // `fields` is the list item's fields inside an {{#each}}, null outside one.
  const path = (p: hbs.AST.PathExpression, fields: Set<string> | null, asList: boolean) => {
    if (p.data) {
      if (!fields || !['index', 'first', 'last'].includes(p.original.slice(1)))
        problems.add(`{{${p.original}}} only works inside {{#each}}`)
      return
    }
    const name = p.original.replace(/^(\.\.\/)+/, '').replace(/^this\./, '')
    if (fields && p.depth === 0 && !p.original.startsWith('this.') && fields.has(name)) return
    if (fields && p.original.startsWith('this.')) {
      if (!fields.has(name)) problems.add(`{{${p.original}}} isn't a field of this list`)
      return
    }
    const v = allowed.get(name)
    if (!v) problems.add(`{{${name}}} isn't a variable this email has`)
    else if (asList && !v.fields) problems.add(`{{#each ${name}}} needs a list`)
  }

  const walk = (node: Node | undefined, fields: Set<string> | null): void => {
    if (!node) return
    switch (node.type) {
      case 'Program':
        for (const s of (node as hbs.AST.Program).body) walk(s, fields)
        return
      case 'MustacheStatement': {
        const m = node as hbs.AST.MustacheStatement
        if (!m.escaped) problems.add('Use {{double braces}}; {{{triple braces}}} are not allowed')
        if (m.params.length || m.hash) problems.add('Only variables go in {{ }}')
        if (m.path.type === 'PathExpression') path(m.path as hbs.AST.PathExpression, fields, false)
        return
      }
      case 'BlockStatement': {
        const b = node as hbs.AST.BlockStatement
        const helper = (b.path as hbs.AST.PathExpression).original
        if (!BLOCK_HELPERS.has(helper) || b.params.length !== 1 || b.hash) {
          problems.add(
            `{{#${helper}}} isn't something templates can use (only #if, #unless and #each)`
          )
          return
        }
        const param = b.params[0]
        if (param.type !== 'PathExpression') {
          problems.add(`{{#${helper}}} needs a variable`)
          return
        }
        path(param as hbs.AST.PathExpression, fields, helper === 'each')
        const list = allowed.get((param as hbs.AST.PathExpression).original)
        walk(b.program, helper === 'each' ? new Set(list?.fields?.map((f) => f.name)) : fields)
        walk(b.inverse, fields)
        return
      }
      case 'ContentStatement':
      case 'CommentStatement':
        return
      default:
        problems.add('Partials and other Handlebars features are not allowed')
    }
  }
  walk(ast, null)
  return [...problems]
}

/** Fills in a checked template. `escape` is false only for the subject, which is plain text, not HTML. */
export function fill(source: string, context: EmailContext, escape = true): string {
  return Handlebars.compile(source, { knownHelpersOnly: true, noEscape: !escape, compat: true })(
    context
  )
}

/** The plain-text copy of an email's HTML: links as "text (url)", paragraphs and line breaks kept. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|head|script)[\s\S]*?<\/\1>/gi, '')
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, text: string) => {
      const label = text.replace(/<[^>]+>/g, '').trim()
      return label && label !== href ? `${label} (${href})` : href
    })
    .replace(/\s*<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|tr|ul|ol|table)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#x3D;/g, '=')
    .replace(/&#x60;/g, '`')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * The Travel HQ frame every email sits in: a royal band with the logo (white and marigold), a white card, and a footer. Tables and inline
 * styles, because that's what Gmail, Outlook and phone mail apps all draw the same way.
 */
export function layout(body: string, footer: string, logoSrc = `cid:${LOGO_CID}`): string {
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F3F6F5;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6F5;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="background:#5A2D91;border-radius:12px 12px 0 0;padding:16px 24px;"><img src="${logoSrc}" width="152" height="36" alt="Travel HQ" style="display:block;border:0;"></td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 12px 12px;padding:24px;font-family:'Instrument Sans',Arial,sans-serif;font-size:16px;line-height:1.5;color:#0F1C2E;">
${body}
</td></tr>
<tr><td style="padding:16px 24px;font-family:Arial,sans-serif;font-size:12px;line-height:1.5;color:#5b6472;text-align:center;">${footer}</td></tr>
</table>
</td></tr>
</table>
</body></html>`
}

/**
 * The logo every email shows, sent inside the email (cid:) rather than linked, so it shows with no website to load it
 * from and isn't blocked as a remote image. The preview uses it as a data: link instead.
 */
export const LOGO_CID = 'travelhq-logo'
export const SUBJECT_PREFIX = '[Travel HQ] '
export const LOGO_PNG = readFileSync(join(__dirname, '../../assets/email-logo.png'))
export const LOGO_DATA_URL = `data:image/png;base64,${LOGO_PNG.toString('base64')}`

export interface RenderedEmail {
  subject: string
  html: string
  text: string
}

/** Renders a template into what is sent: the subject on one line, the HTML in the frame, and its plain-text copy. */
export function render(
  template: { subject: string; body: string },
  context: EmailContext,
  logoSrc?: string
): RenderedEmail {
  // Every subject starts with "[Travel HQ] " (owner's decision, 2026-10-28), added here so no template can drop it.
  const filled = fill(template.subject, context, false).replace(/\s+/g, ' ').trim()
  const subject = filled.startsWith(SUBJECT_PREFIX) ? filled : `${SUBJECT_PREFIX}${filled}`
  // An announcement's text keeps its formatting (bold, lists, links) as HTML; everything the organizer typed is escaped.
  const bodyContext = context.announcement
    ? {
        ...context,
        announcement: {
          ...context.announcement,
          body: new Handlebars.SafeString(
            richTextEmailHtml(context.announcement.body)
          ) as unknown as string,
        },
      }
    : context
  const body = fill(template.body, bodyContext)
  const trip = context.trip && Handlebars.escapeExpression(context.trip.name)
  const organizer = context.trip && Handlebars.escapeExpression(context.trip.organizerName)
  const invite = context.invite && {
    trip: Handlebars.escapeExpression(context.invite.tripName),
    by: Handlebars.escapeExpression(context.invite.inviterName),
  }
  const question = context.question && {
    trip: Handlebars.escapeExpression(context.question.tripName),
    answered: context.question.answer !== '',
  }
  // A trip that doesn't collect payments (issue #153): nobody signed an agreement, and nobody pays anyone through it.
  const pays = context.trip?.collectsPayments !== false
  const payLine = pays ? ` Travel HQ never handles money: you pay ${organizer} directly.` : ''
  const footer =
    context.stopLink && context.peopleInvite
      ? // An invite from Your people (issue #183): its link stops invites from this organizer, not from Travel HQ.
        (context.peopleInvite.pastTripName
          ? `You’re getting this because you joined or asked about ${Handlebars.escapeExpression(context.peopleInvite.pastTripName)}, ` +
            `which ${Handlebars.escapeExpression(context.peopleInvite.organizerName)} runs on Travel HQ. `
          : // Someone the organizer imported: no trip of theirs yet.
            `You’re getting this because ${Handlebars.escapeExpression(context.peopleInvite.organizerName)} added you to their list on Travel HQ. `) +
        `Don’t want invites like this one? <a href="${Handlebars.escapeExpression(context.stopLink)}" style="color:#5A2D91;">Stop invites from ${Handlebars.escapeExpression(context.peopleInvite.organizerName)}</a>.`
      : context.stopLink && context.join
        ? // A join nudge (issue #176): they started joining and aren't on the trip.
          `You’re getting this because you started joining ${Handlebars.escapeExpression(context.join.tripName)}, ` +
          `which ${Handlebars.escapeExpression(context.join.organizerName)} runs on Travel HQ. ` +
          `Don’t want reminders like this one? <a href="${Handlebars.escapeExpression(context.stopLink)}" style="color:#5A2D91;">Stop these emails</a>.`
        : context.stopLink && context.interest
          ? // An announcement to the Interested list (issue #77): no trip context, since they aren't on the trip.
            `You’re getting this update because you said you’re interested in ${Handlebars.escapeExpression(context.interest.tripName)}, ` +
            `which ${Handlebars.escapeExpression(context.interest.organizerName)} runs on Travel HQ. ` +
            `Don’t want updates like this one? <a href="${Handlebars.escapeExpression(context.stopLink)}" style="color:#5A2D91;">Stop updates for this trip</a>.`
          : context.stopLink
            ? `You’re getting this ${context.announcement ? 'update' : 'reminder'} because you’re on ${trip}, which ${organizer} runs on Travel HQ. ` +
              `Don’t want ${context.announcement ? 'updates' : 'reminders'} like this one? <a href="${Handlebars.escapeExpression(context.stopLink)}" style="color:#5A2D91;">Stop updates for this trip</a>.` +
              payLine
            : context.deletion
              ? `You’re getting this because you signed the trip agreement for ${trip}, which ${organizer} deleted from Travel HQ. ` +
                `Travel HQ never handles money: payments go to ${organizer} directly.`
              : context.guest?.signedBy
                ? // Someone signed a traveler up (issue #46): the same line fits the one who signed and the traveler.
                  `You’re getting this because ${Handlebars.escapeExpression(context.guest.signedBy)} ` +
                  (pays
                    ? `signed the trip agreement for ${Handlebars.escapeExpression(context.guest.firstName)} on ${trip}`
                    : `signed ${Handlebars.escapeExpression(context.guest.firstName)} up for ${trip}`) +
                  `, which ${organizer} runs on Travel HQ.` +
                  payLine
                : context.trip
                  ? `You’re getting this because you ${pays ? 'signed the trip agreement for' : 'joined'} ${trip}, which ${organizer} runs on Travel HQ. ` +
                    `While you’re on the trip, you’ll get emails about your spot${pays ? ' and your payments' : ''}. To stop them, reply to this email to ask ` +
                    `${organizer} to take you off the trip.` +
                    payLine
                  : invite
                    ? `You’re getting this because ${invite.by} added you to help run ${invite.trip} on Travel HQ. ` +
                      `If you weren’t expecting it, reply to this email to tell ${invite.by}.`
                    : context.alert
                      ? `You’re getting this because you run trips on Travel HQ and something on them needs you. ` +
                        `We email you at most once every ${context.alert.windowHours === 1 ? 'hour' : `${context.alert.windowHours} hours`}, and only about what’s new; ` +
                        'everything waiting is in the Actions on each trip’s Trip Control.'
                      : context.vendor
                        ? `You’re getting this because you help run ${Handlebars.escapeExpression(context.vendor.tripName)} on Travel HQ and this vendor payment has a due date. ` +
                          'Mark it paid, or take its due date off, and these reminders stop. Travel HQ never handles money: you pay the vendor directly.'
                        : context.organizerDate
                          ? `You’re getting this because you help run ${Handlebars.escapeExpression(context.organizerDate.tripName)} on Travel HQ and this key date, which only organizers see, has a reminder. ` +
                            'Guests don’t get it. To stop it, change the date’s reminder in the trip editor.'
                          : context.giftClaimed
                            ? `You’re getting this because you help run ${Handlebars.escapeExpression(context.giftClaimed.tripName)} on Travel HQ and a spot on it was given as a gift.`
                            : context.addOn
                              ? `You’re getting this because you own ${Handlebars.escapeExpression(context.addOn.tripName)} on Travel HQ and a guest added an add-on. Travel HQ never handles money: they pay you directly.`
                              : context.help
                                ? 'You’re getting this because you asked Travel HQ a question from the Help button. Reply to this email to ask a follow-up.'
                                : context.itinerary
                                  ? `You’re getting this because ${Handlebars.escapeExpression(context.itinerary.sharerName)} shared an itinerary with you on Travel HQ. ` +
                                    `If you weren’t expecting it, reply to this email to tell ${Handlebars.escapeExpression(context.itinerary.sharerName)}.`
                                  : question
                                    ? question.answered
                                      ? `You’re getting this because you asked a question about ${question.trip} on Travel HQ.`
                                      : `You’re getting this because someone asked a question about ${question.trip}, which you run on Travel HQ. ` +
                                        'Reply to this email to answer them directly.'
                                    : 'Sent from the contact form on Travel HQ. Reply to answer them.'
  return {
    subject,
    html: layout(body, footer, logoSrc),
    text: `${htmlToText(body)}\n\n--\n${htmlToText(footer)}`,
  }
}
