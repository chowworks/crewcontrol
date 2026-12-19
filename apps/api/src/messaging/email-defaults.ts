import type { EmailContext, VariableGroup } from './email-template'

/** The emails Travel HQ sends. Each starts with the wording here; the admin's version (EmailTemplate) replaces it. */
export interface EmailKind {
  kind: string
  name: string
  /** When it goes out, in one line, for the Emails page. */
  when: string
  groups: VariableGroup[]
  subject: string
  body: string
  /** A reminder: optional, so it carries "Stop updates for this trip" in its footer. */
  stopLink?: true
}

/**
 * The guest's payment plan: the price, each payment with its due date, and a plain line when no date is set, so a
 * guest always knows what's due when (owner's ask, 2026-11-01). `whose` is "Your" or the traveler's name.
 */
const plan = (
  whose: string
) => `<p>${whose} price is <strong>{{paymentDetails.price}}</strong>{{#if paymentDetails.onePayment}}, paid in one payment{{#if paymentDetails.firstDue}}, due by <strong>{{paymentDetails.firstDue}}</strong>{{/if}}.{{else}}, paid in {{paymentDetails.installmentCount}} payments:{{/if}}</p>
{{#unless paymentDetails.onePayment}}<ul>
{{#each paymentDetails.plan}}<li><strong>{{amount}}</strong>{{#if date}}, due by {{date}}{{/if}}{{#if paidTo}}, to {{paidTo}}{{else}}{{#if way}}, by {{way}}{{/if}}{{/if}}</li>
{{/each}}</ul>{{/unless}}
{{#if paymentDetails.adjustments}}<p>With credits and charges ({{paymentDetails.adjustments}}), the total is {{paymentDetails.total}}.</p>{{/if}}
{{#unless paymentDetails.datesSet}}<p>{{trip.organizerName}} hasn’t set {{#if paymentDetails.onePayment}}a due date{{else}}due dates{{/if}} yet.</p>{{/unless}}`

export const EMAIL_KINDS: EmailKind[] = [
  {
    kind: 'joined',
    name: 'Signed the trip agreement',
    when: 'To a guest right after they sign, with their copy and, when they can pay now, how to pay.',
    groups: ['trip', 'guest', 'paymentDetails'],
    subject: 'You signed up for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
{{#if trip.collectsPayments}}<p>You signed the trip agreement for <strong>{{trip.name}}</strong>, {{trip.dates}}.</p>{{else}}<p>You joined <strong>{{trip.name}}</strong>, {{trip.dates}}.</p>{{/if}}
{{#if guest.waitlisted}}
<p>The trip is full right now, so you're on the waitlist. {{trip.organizerName}} will let you know if a spot opens.</p>
{{else}}{{#if guest.canPay}}
${plan('Your')}
<p>If you haven't paid yet, send {{#if paymentDetails.toOrganizer}}{{trip.organizerName}} {{/if}}{{#if paymentDetails.deposit}}your deposit, <strong>{{paymentDetails.dueNow}}</strong>,{{else}}<strong>{{paymentDetails.dueNow}}</strong>{{/if}} to save your spot, {{#if paymentDetails.oneMethod}}this way{{else}}one of these ways{{/if}}:</p>
{{#if paymentDetails.depositKept}}<p>The deposit isn't refundable if you drop out later.</p>{{/if}}
<ul>
{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}{{#if note}}<br>{{note}}{{/if}}</li>
{{/each}}</ul>
{{#if paymentDetails.instructions}}<p>{{paymentDetails.instructions}}</p>{{/if}}
{{#if paymentDetails.receiptsEmail}}<p>Then forward the {{paymentDetails.receiptToForward}} to <strong>{{paymentDetails.receiptsEmail}}</strong> from the email you sign in with, and it’s recorded for you. Or press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{else}}<p>Then press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{/if}}
{{else}}{{#if guest.accepted}}
<p>You’re in. You’re going!</p>
{{else}}
<p>{{trip.organizerName}} will look at your spot next.{{#if trip.collectsPayments}} Once you're accepted, your trip page shows how to pay.{{/if}}</p>
{{/if}}{{/if}}{{/if}}
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>
{{#if trip.collectsPayments}}<p>Your copy of the agreement is there too.</p>{{/if}}`,
  },
  {
    kind: 'accepted',
    name: 'Accepted onto the trip',
    when: 'To a guest when they’re accepted: on a trip where the organizer accepts each guest first, with how to pay; on a trip where guests pay first, once their payment is in.',
    groups: ['trip', 'guest', 'paymentDetails'],
    subject: 'You’re in: {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{trip.organizerName}} accepted you for <strong>{{trip.name}}</strong>, {{trip.dates}}. You’re going!</p>
{{#if trip.paysFirst}}
<p>Your payment arrived, so the spot is yours. So far you’ve paid {{paymentDetails.paid}} of {{paymentDetails.total}}.</p>
${plan('Your')}
{{else}}{{#if guest.canPay}}
${plan('Your')}
<p>{{#if paymentDetails.onePayment}}Your payment{{else}}{{#if paymentDetails.deposit}}Your deposit{{else}}Your first payment{{/if}}{{/if}}, <strong>{{paymentDetails.firstPayment}}</strong>, saves your spot{{#if paymentDetails.depositKept}} and isn't refundable if you drop out later{{/if}}. Send it {{#if paymentDetails.toOrganizer}}to {{trip.organizerName}} {{/if}}{{#if paymentDetails.oneMethod}}this way{{else}}one of these ways{{/if}}:</p>
<ul>
{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}{{#if note}}<br>{{note}}{{/if}}</li>
{{/each}}</ul>
{{#if paymentDetails.instructions}}<p>{{paymentDetails.instructions}}</p>{{/if}}
{{#if paymentDetails.receiptsEmail}}<p>Then forward the {{paymentDetails.receiptToForward}} to <strong>{{paymentDetails.receiptsEmail}}</strong> from the email you sign in with, and it’s recorded for you. Or press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{else}}<p>Then press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{/if}}
{{/if}}{{/if}}
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>
{{#if trip.collectsPayments}}<p>Your payment plan, your payments and your copy of the agreement are there.</p>{{/if}}`,
  },
  {
    kind: 'gift_joined',
    name: 'Signed for a gifted spot',
    when: 'To a guest right after they sign through a gift link: their spot is a gift, so they’re in with nothing to pay.',
    groups: ['trip', 'guest', 'paymentDetails'],
    subject: 'You’re going: {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>You signed the trip agreement for <strong>{{trip.name}}</strong>, {{trip.dates}}. Your spot is a gift from {{guest.giftFrom}}{{#if paymentDetails.gift}} ({{paymentDetails.gift}}){{/if}}, so there’s nothing to pay. You’re going!</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>
<p>Your copy of the agreement is there too.</p>`,
  },
  {
    kind: 'gift_given',
    name: 'Spot given as a gift',
    when: 'To a guest already on the trip when an organizer gives them what they have left to pay as a gift.',
    groups: ['trip', 'guest', 'paymentDetails'],
    subject: '{{guest.giftFrom}} covered your spot on {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>Good news: {{guest.giftFrom}} is giving you your spot on <strong>{{trip.name}}</strong>, {{trip.dates}}, as a gift{{#if paymentDetails.gift}}. It covers {{paymentDetails.gift}}{{/if}}, so you have nothing left to pay.</p>
<p>What you already paid stays recorded on your trip page.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'gift_claimed',
    name: 'Gift claimed',
    when: 'To the organizer who gave a spot as a gift, and the trip’s owners, when the person it was for signs through the gift link.',
    groups: ['giftClaimed'],
    subject: '{{giftClaimed.guestName}} claimed their gift: {{giftClaimed.tripName}}',
    body: `<p>Hi {{giftClaimed.firstName}},</p>
<p>{{giftClaimed.guestName}} opened the gift from {{giftClaimed.giverName}} and signed the trip agreement for <strong>{{giftClaimed.tripName}}</strong>. They’re accepted, with nothing to pay.</p>
<p>The gift counts as money {{giftClaimed.giverName}} put in, on Trip Financials.</p>
<p><a href="{{giftClaimed.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open Trip Control</a></p>`,
  },
  {
    kind: 'add_on_picked',
    name: 'Add-on added',
    when: 'To the trip’s owners when a guest who already signed adds an add-on on their trip page, like a boat day.',
    groups: ['addOn'],
    subject: '{{addOn.guestName}} added {{addOn.name}}: {{addOn.tripName}}',
    body: `<p>Hi {{addOn.firstName}},</p>
<p>{{addOn.guestName}} added <strong>{{addOn.name}}</strong> ({{addOn.price}}) to their spot on <strong>{{addOn.tripName}}</strong>. It’s on their balance now, with their last payment.</p>
<p>To take it off, open their Details in Trip Control and remove the charge.</p>
<p><a href="{{addOn.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open Trip Control</a></p>`,
  },
  {
    kind: 'room_assigned',
    name: 'Your room',
    when: 'To each guest the room planner moves, when the organizer applies the plan and ticks “Email the guests their new room”.',
    groups: ['trip', 'guest', 'paymentDetails'],
    subject: 'Your room for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{trip.organizerName}} put you in <strong>{{guest.room}}</strong> for <strong>{{trip.name}}</strong>, {{trip.dates}}.</p>
{{#if guest.canPay}}{{#if paymentDetails.adjustments}}<p>With credits and charges ({{paymentDetails.adjustments}}), your total is {{paymentDetails.total}}.</p>{{/if}}{{/if}}
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>
<p>Questions about it? Reply to this email.</p>`,
  },
  {
    kind: 'spot_offered',
    name: 'A spot opened',
    when: 'To a guest on the waitlist when the organizer offers them a spot that opened, with how to pay for it.',
    groups: ['trip', 'guest', 'paymentDetails'],
    subject: 'A spot opened on {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>Good news: a spot opened on <strong>{{trip.name}}</strong>, {{trip.dates}}, and {{trip.organizerName}} offered it to you.</p>
<p>Spots go first come, first served: the first payment {{trip.organizerName}} confirms takes it. If you want it, pay soon.</p>
{{#if guest.canPay}}
${plan('Your')}
<p>Send {{#if paymentDetails.toOrganizer}}{{trip.organizerName}} {{/if}}<strong>{{paymentDetails.dueNow}}</strong> {{#if paymentDetails.oneMethod}}this way{{else}}one of these ways{{/if}}:</p>
{{#if paymentDetails.depositKept}}<p>The deposit isn't refundable if you drop out later.</p>{{/if}}
<ul>
{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}{{#if note}}<br>{{note}}{{/if}}</li>
{{/each}}</ul>
{{#if paymentDetails.instructions}}<p>{{paymentDetails.instructions}}</p>{{/if}}
{{#if paymentDetails.receiptsEmail}}<p>Then forward the {{paymentDetails.receiptToForward}} to <strong>{{paymentDetails.receiptsEmail}}</strong> from the email you sign in with, and it’s recorded for you. Or press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{else}}<p>Then press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{/if}}
{{/if}}
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'offer_withdrawn',
    name: 'Offered spot no longer available',
    when: 'To a guest on the waitlist when a spot the organizer offered them is no longer available.',
    groups: ['trip', 'guest'],
    subject: 'Sorry, the spot on {{trip.name}} is no longer available',
    body: `<p>Hi {{guest.firstName}},</p>
<p>We’re really sorry. The spot {{trip.organizerName}} offered you on <strong>{{trip.name}}</strong> is no longer available.</p>
<p>Spots go first come, first served, and this one was filled before your payment came in. We know that’s disappointing.</p>
<p>You’re still on the waitlist, so if another spot opens, {{trip.organizerName}} can offer it to you and we’ll email you right away. If you already sent money, reply to this email to sort it out with {{trip.organizerName}}.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'dropped_out',
    name: 'Dropped out',
    when: 'To an accepted guest the organizer marks as dropped out, with what they paid, what was kept and what was sent back. Again if the refund changes.',
    groups: ['trip', 'guest', 'dropOut'],
    subject: 'You’re off {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{trip.organizerName}} marked you as dropped out of <strong>{{trip.name}}</strong>, {{trip.dates}}. You’re no longer on the trip, and your spot is open for someone else.</p>
{{#if trip.collectsPayments}}{{#unless dropOut.gifted}}<p>Here’s where your money stands, under the refund terms in the agreement you signed:</p>
<ul>
<li>You paid: <strong>{{dropOut.paid}}</strong></li>
<li>{{trip.organizerName}} kept: <strong>{{dropOut.kept}}</strong></li>
<li>Sent back to you: <strong>{{dropOut.refund}}</strong></li>
</ul>
<p>{{trip.organizerName}} sends refunds directly; Travel HQ never handles money.</p>{{/unless}}{{/if}}
<p>If something here looks wrong, reply to this email to sort it out with {{trip.organizerName}}.</p>`,
  },
  {
    kind: 'guest_removed',
    name: 'Removed from the trip',
    when: 'To a guest the organizer removed from the trip, for a sign-up made by mistake (only when no payment was recorded).',
    groups: ['trip', 'guest'],
    subject: 'You’ve been removed from {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{trip.organizerName}} removed you from <strong>{{trip.name}}</strong>, {{trip.dates}}. You’re no longer signed up, and no spot is held for you.</p>
{{#if trip.collectsPayments}}<p>No payments were recorded for you, so there’s nothing to refund.</p>{{/if}}
<p>If you think this was a mistake, reply to this email to sort it out with {{trip.organizerName}}.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open the trip page</a></p>`,
  },
  {
    kind: 'signed_up_for',
    name: 'Signed someone else up',
    when: 'To someone who signs up a traveler they look after (a child, a friend), with their copy and, when they can pay now, how to pay.',
    groups: ['trip', 'guest', 'paymentDetails'],
    subject: 'You signed {{guest.firstName}} up for {{trip.name}}',
    body: `<p>Hi {{guest.signedByFirstName}},</p>
<p>You signed <strong>{{guest.fullName}}</strong> up for <strong>{{trip.name}}</strong>, {{trip.dates}}{{#if trip.collectsPayments}}, and signed the trip agreement for them{{/if}}.</p>
{{#if guest.waitlisted}}
<p>The trip is full right now, so {{guest.firstName}} is on the waitlist. {{trip.organizerName}} will let you know if a spot opens.</p>
{{else}}{{#if guest.canPay}}
${plan('{{guest.firstName}}’s')}
<p>If you haven't paid yet, send {{#if paymentDetails.toOrganizer}}{{trip.organizerName}} {{/if}}<strong>{{paymentDetails.dueNow}}</strong> to save {{guest.firstName}}’s spot, {{#if paymentDetails.oneMethod}}this way{{else}}one of these ways{{/if}}:</p>
{{#if paymentDetails.depositKept}}<p>The deposit isn't refundable if {{guest.firstName}} drops out later.</p>{{/if}}
<ul>
{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}{{#if note}}<br>{{note}}{{/if}}</li>
{{/each}}</ul>
{{#if paymentDetails.instructions}}<p>{{paymentDetails.instructions}}</p>{{/if}}
{{#if paymentDetails.receiptsEmail}}<p>Then forward the {{paymentDetails.receiptToForward}} to <strong>{{paymentDetails.receiptsEmail}}</strong> from the email you sign in with, and it’s recorded for you. Or press "I've paid" on the trip page so {{trip.organizerName}} knows to look for it.</p>{{else}}<p>Then press "I've paid" on the trip page so {{trip.organizerName}} knows to look for it.</p>{{/if}}
{{else}}{{#if guest.accepted}}
<p>{{guest.firstName}} is in. They’re going!</p>
{{else}}
<p>{{trip.organizerName}} will look at {{guest.firstName}}’s spot next.{{#if trip.collectsPayments}} Once they’re accepted, the trip page shows how to pay.{{/if}}</p>
{{/if}}{{/if}}{{/if}}
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open the trip page</a></p>
{{#if trip.collectsPayments}}<p>Your copy of the agreement is there too.</p>{{/if}}`,
  },
  {
    kind: 'signed_up_by',
    name: 'Signed up by someone else',
    when: 'To a traveler someone else signed up, when the traveler’s email isn’t that person’s own.',
    groups: ['trip', 'guest'],
    subject: '{{guest.signedByFirstName}} signed you up for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{guest.signedBy}} signed you up for <strong>{{trip.name}}</strong>, {{trip.dates}}{{#if trip.collectsPayments}}, and signed the trip agreement for you. {{guest.signedByFirstName}} looks after your payments{{/if}}.</p>
{{#if guest.waitlisted}}<p>The trip is full right now, so you’re on the waitlist.</p>{{/if}}
<p>To see the trip and your place on it, sign in to Travel HQ with this email address, <strong>{{guest.email}}</strong>, and press "That’s me" on the join page.</p>
<p><a href="{{trip.joinLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open the join page</a></p>
<p>Questions? Reply to this email to reach {{trip.organizerName}}.</p>`,
  },
  {
    kind: 'invite',
    name: 'Added to help run a trip',
    when: 'To someone a trip’s owner adds on its People screen, as an organizer or an owner. Replies go to whoever added them.',
    groups: ['invite'],
    subject: '{{invite.inviterName}} added you to help run {{invite.tripName}}',
    body: `<p>Hi,</p>
<p>{{invite.inviterName}} added you as {{#if invite.isOwner}}an owner{{else}}an organizer{{/if}} of <strong>{{invite.tripName}}</strong>, {{invite.dates}}, on Travel HQ.</p>
<p>{{#if invite.isOwner}}You can run everything {{invite.inviterName}} can: the trip page, its guests and their payments, and who helps run it.{{else}}You can help with the trip page, its guests and their payments.{{/if}}</p>
{{#if invite.signedUp}}
<p><a href="{{invite.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open the trip</a></p>
{{else}}
<p>To get in, make a Travel HQ account with this email address, <strong>{{invite.email}}</strong>. The trip is there as soon as you sign in.</p>
<p><a href="{{invite.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Make your account</a></p>
{{/if}}
<p>Questions? Reply to this email and it goes to {{invite.inviterName}}.</p>`,
  },
  {
    kind: 'payment_reminder',
    name: 'Payment reminder',
    when: 'To each guest who still owes something by an installment’s due date, the days before it the organizer chose, and again the morning it’s due.',
    groups: ['trip', 'guest', 'paymentDetails', 'reminder'],
    stopLink: true,
    subject: '{{reminder.amountDue}} due {{reminder.when}} for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>A payment for <strong>{{trip.name}}</strong> is due {{reminder.when}}, on {{reminder.date}}. By then, send {{#if paymentDetails.toOrganizer}}{{trip.organizerName}} {{/if}}<strong>{{reminder.amountDue}}</strong>.</p>
{{#if guest.canPay}}
<p>Send it {{#if paymentDetails.oneMethod}}this way{{else}}one of these ways{{/if}}:</p>
<ul>
{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}{{#if note}}<br>{{note}}{{/if}}</li>
{{/each}}</ul>
{{#if paymentDetails.instructions}}<p>{{paymentDetails.instructions}}</p>{{/if}}
{{#if paymentDetails.receiptsEmail}}<p>Then forward the {{paymentDetails.receiptToForward}} to <strong>{{paymentDetails.receiptsEmail}}</strong> from the email you sign in with, and it’s recorded for you. Or press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{else}}<p>Then press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{/if}}
{{/if}}
<p>So far you've paid {{paymentDetails.paid}} of {{paymentDetails.total}}.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'payment_late',
    name: 'Late payment nudge',
    when: 'To a guest who still owes after an installment’s due date: a day later and a week later when the organizer turned on late nudges, or when an organizer taps Nudge.',
    groups: ['trip', 'guest', 'paymentDetails', 'reminder'],
    stopLink: true,
    subject: 'A friendly nudge: {{reminder.amountDue}} for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>A payment for <strong>{{trip.name}}</strong> was due {{reminder.date}}{{#if reminder.late}}, {{reminder.late}} ago{{/if}}, and it isn't marked paid yet. Send {{#if paymentDetails.toOrganizer}}{{trip.organizerName}} {{/if}}<strong>{{reminder.amountDue}}</strong> to catch up.</p>
{{#if guest.canPay}}
<p>Send it {{#if paymentDetails.oneMethod}}this way{{else}}one of these ways{{/if}}:</p>
<ul>
{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}{{#if note}}<br>{{note}}{{/if}}</li>
{{/each}}</ul>
{{#if paymentDetails.instructions}}<p>{{paymentDetails.instructions}}</p>{{/if}}
{{#if paymentDetails.receiptsEmail}}<p>Then forward the {{paymentDetails.receiptToForward}} to <strong>{{paymentDetails.receiptsEmail}}</strong> from the email you sign in with, and it’s recorded for you. Or press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{else}}<p>Then press "I've paid" on your trip page so {{trip.organizerName}} knows to look for it.</p>{{/if}}
{{/if}}
<p>Already sent it, or need more time? Reply to this email and it goes to {{trip.organizerName}}.</p>
<p>So far you've paid {{paymentDetails.paid}} of {{paymentDetails.total}}.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'payment_not_received',
    name: 'Payment not received',
    when: 'To a guest a minute after an organizer marks a payment they reported (or a receipt they forwarded) not received, with why if the organizer said.',
    groups: ['trip', 'guest', 'paymentDetails', 'payment'],
    subject: 'Your {{payment.amount}} payment for {{trip.name}} hasn’t arrived',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{trip.organizerName}} marked the <strong>{{payment.amount}}</strong> {{payment.method}} payment you sent on {{payment.sentOn}} for <strong>{{trip.name}}</strong> as not received.</p>
{{#if payment.reason}}<p>{{trip.organizerName}} says: “{{payment.reason}}”</p>{{/if}}
<p>Check that it went through and went to the right place. If it bounced or never left, send it again{{#if guest.canPay}} {{#if paymentDetails.oneMethod}}this way{{else}}one of these ways{{/if}}:</p>
<ul>
{{#each paymentDetails.methods}}<li>{{name}}: {{handle}}{{#if note}}<br>{{note}}{{/if}}</li>
{{/each}}</ul>
{{#if paymentDetails.instructions}}<p>{{paymentDetails.instructions}}</p>{{/if}}
{{#if paymentDetails.receiptsEmail}}<p>Then forward the {{paymentDetails.receiptToForward}} to <strong>{{paymentDetails.receiptsEmail}}</strong> from the email you sign in with, and it’s recorded for you. Or press "I've paid" on your trip page.</p>{{else}}<p>Then press "I've paid" on your trip page.</p>{{/if}}{{else}}, then press "I've paid" on your trip page.</p>{{/if}}
<p>Think it did arrive? Reply to this email and it goes to {{trip.organizerName}}.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'date_reminder',
    name: 'Key date reminder',
    when: 'To each accepted guest, the days before a key date the organizer chose (book flights, ferry, rental car).',
    groups: ['trip', 'guest', 'reminder'],
    stopLink: true,
    subject: 'Coming up {{reminder.when}}: {{reminder.label}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>A reminder for <strong>{{trip.name}}</strong>: <strong>{{reminder.label}}</strong> is {{reminder.when}}, on {{reminder.date}}.</p>
<p>Questions? Reply to this email to reach {{trip.organizerName}}.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'announcement',
    name: 'Announcement',
    when: 'To the accepted guests an organizer posts an announcement to, when they tick “Email it to them too”.',
    groups: ['trip', 'guest', 'announcement'],
    stopLink: true,
    subject: '{{announcement.from}} posted an update for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{announcement.from}} posted an update for <strong>{{trip.name}}</strong>:</p>
<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{announcement.body}}</div>
<p>Questions? Reply under it on your trip page so everyone sees the answer, or reply to this email to reach {{trip.organizerName}}.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trip page</a></p>`,
  },
  {
    kind: 'request_sent',
    name: 'Request to guests',
    when: 'To each guest an organizer sends a request to (issue #18), asking them to answer its questions on their trip page.',
    groups: ['trip', 'guest', 'request'],
    subject: '{{request.from}} needs your answers for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{request.from}} needs your answers for <strong>{{trip.name}}</strong>: <strong>{{request.title}}</strong>.</p>
{{#if request.note}}<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{request.note}}</div>{{/if}}
<p>Please answer by <strong>{{request.dueDate}}</strong> on your trip page. Only {{trip.organizerName}} and the trip’s organizers see your answers.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Answer on your trip page</a></p>`,
  },
  {
    kind: 'request_reminder',
    name: 'Request to guests: reminder',
    when: 'To each guest who hasn’t answered a request yet, when an organizer presses Remind.',
    groups: ['trip', 'guest', 'request'],
    subject: 'Reminder: {{request.from}} still needs your answers for {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{request.from}} is still waiting on your answers to <strong>{{request.title}}</strong> for <strong>{{trip.name}}</strong>. They were due by <strong>{{request.dueDate}}</strong>.</p>
<p>It only takes a minute on your trip page.</p>
<p><a href="{{trip.pageLink}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Answer on your trip page</a></p>`,
  },
  {
    kind: 'announcement_interested',
    name: 'Announcement to Interested',
    when: 'To each person on a trip’s Interested list who isn’t on the trip yet, when an organizer posts an announcement and ticks “Also email the Interested list”.',
    groups: ['interest', 'announcement'],
    stopLink: true,
    subject: '{{announcement.from}} posted an update for {{interest.tripName}}',
    body: `<p>Hi {{interest.firstName}},</p>
<p>You said you were interested in <strong>{{interest.tripName}}</strong>, {{interest.dates}}. {{announcement.from}} posted an update:</p>
<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{announcement.body}}</div>
<p>Questions? Reply to this email to reach {{interest.organizerName}}.</p>
<p><a href="{{interest.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open the trip page</a></p>`,
  },
  {
    kind: 'question_asked',
    name: 'Question asked',
    when: 'To each owner and organizer of a trip when someone asks a question on its trip page. Replying answers the person who asked.',
    groups: ['question'],
    subject: 'New question about {{question.tripName}}, from {{question.askerName}}',
    body: `<p>{{question.askerName}} asked a question about <strong>{{question.tripName}}</strong>:</p>
<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{question.question}}</div>
<p>You or another organizer can answer it in Trip Control, for everyone on the trip page or just for {{question.askerName}}. Either way, we email them the answer.</p>
<p><a href="{{question.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Answer in Trip Control</a></p>`,
  },
  {
    kind: 'organizer_actions',
    name: 'Something needs you',
    when: 'To each owner and organizer when something new needs them in a trip’s Actions (a payment to confirm, a guest to accept, a trip change request). One email for all their trips, then none for the hours set in System Settings; what comes up meanwhile goes in the next one. Questions have their own email.',
    groups: ['alert'],
    subject:
      '{{alert.count}} new {{#if alert.single}}thing needs{{else}}things need{{/if}} you on your trips',
    body: `<p>Hi {{alert.firstName}},</p>
<p>Here’s what’s new on your trips since we last wrote:</p>
{{#each alert.trips}}<p style="margin:0 0 12px;"><strong>{{name}}</strong><br>{{summary}}<br><a href="{{link}}" style="color:#5A2D91;font-weight:600;">Open Trip Control</a></p>
{{/each}}
<p>Guests are waiting on these, so the sooner the better.</p>
<p><a href="{{alert.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">See your trips</a></p>`,
  },
  {
    kind: 'vendor_reminder',
    name: 'Vendor payment reminder',
    when: 'To each owner and organizer of a trip, a week before a vendor payment on its Trip Financials is due and again the morning it’s due, while it isn’t marked paid.',
    groups: ['vendor'],
    subject:
      '{{#if vendor.dueToday}}Due today{{else}}Due {{vendor.when}}{{/if}}: {{vendor.amount}} to {{vendor.payee}}',
    body: `<p>Hi {{vendor.firstName}},</p>
<p>A payment for <strong>{{vendor.tripName}}</strong> is due {{vendor.when}}{{#unless vendor.dueToday}}, on {{vendor.dueDate}}{{/unless}}:</p>
<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;"><strong>{{vendor.amount}} to {{vendor.payee}}</strong>{{#if vendor.description}}<br>{{vendor.description}}{{/if}}</div>
<p>Once you’ve paid it, mark it paid in Trip Control so everyone running the trip knows.</p>
<p><a href="{{vendor.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open Trip Control</a></p>`,
  },
  {
    kind: 'organizer_date_reminder',
    name: 'Organizer-only date reminder',
    when: 'To each owner and organizer of a trip, the days before a key date ticked “Only organizers” that the organizer chose. Guests never get it.',
    groups: ['organizerDate'],
    subject: 'Coming up {{organizerDate.when}}: {{organizerDate.label}}',
    body: `<p>Hi {{organizerDate.firstName}},</p>
<p>A reminder for <strong>{{organizerDate.tripName}}</strong>, only for the people running it: <strong>{{organizerDate.label}}</strong> is {{organizerDate.when}}, on {{organizerDate.date}}.</p>
<p><a href="{{organizerDate.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open Trip Control</a></p>`,
  },
  {
    kind: 'question_answered',
    name: 'Question answered',
    when: 'To the person who asked a question on a trip page, when an organizer answers it.',
    groups: ['question'],
    subject: 'Your question about {{question.tripName}} was answered',
    body: `<p>Hi {{question.askerName}},</p>
<p>You asked about <strong>{{question.tripName}}</strong>:</p>
<p style="font-weight:600;">{{question.question}}</p>
<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{question.answer}}</div>
<p>{{#if question.private}}Only you see this answer on the trip page.{{else}}It's on the trip page for everyone, without your name.{{/if}}</p>
<p><a href="{{question.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open the trip page</a></p>`,
  },
  {
    kind: 'change_closed',
    name: 'Trip change request answered',
    when: 'To a guest who asked for a change to their trip, when an organizer marks it done or not possible. Replying reaches that organizer.',
    groups: ['change'],
    subject:
      '{{#if change.done}}Done: your trip change for {{change.tripName}}{{else}}About your trip change for {{change.tripName}}{{/if}}',
    body: `<p>Hi {{change.firstName}},</p>
<p>You asked for a change to <strong>{{change.tripName}}</strong>:</p>
<p style="font-weight:600;white-space:pre-wrap;">{{change.request}}</p>
<p>{{#if change.done}}The organizers marked it done.{{else}}The organizers can’t make this change.{{/if}}</p>
{{#if change.reply}}<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{change.reply}}</div>{{/if}}
<p>Questions? Reply to this email.</p>
<p><a href="{{change.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open the trip page</a></p>`,
  },
  {
    kind: 'signups_open',
    name: 'Sign-ups are open',
    when: 'To each person who said they’re interested in a save the date, when an organizer opens sign-ups and presses “Email them”. Not to anyone who stopped updates for the trip.',
    groups: ['interest'],
    stopLink: true,
    subject: 'Sign-ups are open: {{interest.tripName}}',
    body: `<p>Hi {{interest.firstName}},</p>
<p>You said you were interested in <strong>{{interest.tripName}}</strong>, {{interest.dates}}. Sign-ups are open now.</p>
<p>To save your spot, sign up on the trip page. It takes a minute: you're already signed in, so your details are filled in.</p>
<p><a href="{{interest.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Sign up</a></p>
<p>Questions? Reply to this email to ask {{interest.organizerName}}.</p>`,
  },
  {
    kind: 'join_closing',
    name: 'Joining closes soon',
    when: 'To each person on a trip’s Interested list who hasn’t joined, 3 days before the time the organizer set for joining to close. Once each. Not while the trip is a save the date, unpublished or full, and not to anyone who stopped updates for the trip.',
    groups: ['interest'],
    stopLink: true,
    subject: 'Joining closes {{interest.closes}}: {{interest.tripName}}',
    body: `<p>Hi {{interest.firstName}},</p>
<p>You said you were interested in <strong>{{interest.tripName}}</strong>, {{interest.dates}}. Joining closes <strong>{{interest.closes}}</strong>.</p>
<p>After that, anyone new goes on the waitlist. To get a spot, join before then. It takes a minute, and you're already signed in.</p>
<p><a href="{{interest.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Join the trip</a></p>
<p>Questions? Reply to this email to ask {{interest.organizerName}}.</p>`,
  },
  {
    kind: 'join_nudge',
    name: 'Finish joining nudge',
    when: 'To someone who signed in on a trip’s join page and didn’t finish joining: 2 days later and a week later, when the organizer turned on join nudges. Not while the trip is full or has started, not to someone holding a gift they haven’t opened, and not to anyone who stopped these emails.',
    groups: ['join'],
    stopLink: true,
    subject: 'Still want in? {{join.tripName}}',
    body: `<p>Hi {{join.firstName}},</p>
<p>You started joining <strong>{{join.tripName}}</strong>, {{join.dates}}, but didn't finish, so you don't have a spot yet.</p>
<p>It takes a minute, and you're already signed in.</p>
<p><a href="{{join.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Finish joining</a></p>
<p>Changed your mind? No problem, you can ignore this. Questions? Reply to this email to ask {{join.organizerName}}.</p>`,
  },
  {
    kind: 'people_invite',
    name: 'Invite from Your people',
    when: 'To each person an organizer ticks on Your people and invites to one of their trips. Never to someone already on that trip, invited to it before, whose emails bounced or were marked spam, or who stopped invites from that organizer. Replying reaches the organizer.',
    groups: ['peopleInvite'],
    stopLink: true,
    subject: '{{peopleInvite.organizerName}} invited you: {{peopleInvite.tripName}}',
    body: `<p>Hi {{peopleInvite.firstName}},</p>
<p>{{peopleInvite.organizerName}} is putting together <strong>{{peopleInvite.tripName}}</strong>{{#if peopleInvite.dates}}, {{peopleInvite.dates}}{{/if}}, and wants you there.</p>
<p>The dates, the plan and what it costs are all on the trip page.</p>
<p><a href="{{peopleInvite.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">See the trip</a></p>
<p>Questions? Reply to this email to ask {{peopleInvite.organizerName}}.</p>`,
  },
  {
    kind: 'trip_deleted',
    name: 'Trip deleted',
    when: 'To each guest who signed, when an owner deletes their trip: their signed agreement and payments, to keep.',
    groups: ['trip', 'guest', 'paymentDetails', 'deletion'],
    subject: 'Your copy of {{trip.name}}',
    body: `<p>Hi {{guest.firstName}},</p>
<p>{{trip.organizerName}} deleted <strong>{{trip.name}}</strong> ({{trip.dates}}) from Travel HQ, so its trip page is gone. Travel HQ erases the trip on {{deletion.eraseDate}}.</p>
<p>Here is your own record of it to keep: what you paid, and the agreement you signed, attached in full. If you're not sure what this means for the trip, reply to this email to ask {{trip.organizerName}}.</p>
<h3 style="margin:24px 0 8px;font-size:17px;">Your payments</h3>
{{#if deletion.payments}}<ul>
{{#each deletion.payments}}<li>{{date}}: {{amount}} by {{how}} ({{status}})</li>
{{/each}}</ul>{{else}}<p>No payments were recorded.</p>{{/if}}
<p>Price {{paymentDetails.total}} · Paid {{paymentDetails.paid}} · Left to pay {{paymentDetails.left}}</p>
<h3 style="margin:24px 0 8px;font-size:17px;">The agreement you signed</h3>
<p>You signed it on {{deletion.signedOn}} as {{deletion.signedName}}. Your copy is attached, exactly as you signed it.</p>`,
  },
  {
    kind: 'help_answered',
    name: 'Help question answered',
    when: 'To an organizer who asked a question from the Help button, when an admin answers it in the Admin toolbox. Replying reaches support.',
    groups: ['help'],
    subject: 'Your question about Travel HQ',
    body: `<p>Hi {{help.firstName}},</p>
<p>You asked:</p>
<p style="font-weight:600;">{{help.question}}</p>
<div style="border-left:4px solid #5A2D91;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{help.answer}}</div>
<p>Anything else? Reply to this email, or tap Help on any organizer page.</p>
<p><a href="{{help.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open your trips</a></p>`,
  },
  {
    kind: 'itinerary_shared',
    name: 'Itinerary shared',
    when: 'To the email an organizer shares an itinerary with from Your itineraries, the first time they share that itinerary with that email. Replying reaches the organizer who shared it.',
    groups: ['itinerary'],
    subject: '{{itinerary.sharerName}} shared an itinerary with you: {{itinerary.title}}',
    body: `<p>Hi,</p>
<p>{{itinerary.sharerName}} shared the itinerary <strong>{{itinerary.title}}</strong> ({{itinerary.days}}) with you on Travel HQ.</p>
<p>{{#if itinerary.managed}}It’s a managed copy: {{itinerary.sharerName}} keeps it up to date, and you see their changes. Add it to any of your trips, or make your own copy to change it.{{else}}It’s your own copy: change it as you like and add it to any of your trips.{{/if}}</p>
{{#if itinerary.signedUp}}
<p><a href="{{itinerary.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Open Your itineraries</a></p>
{{else}}
<p>To see it, make a Travel HQ account with this email address, <strong>{{itinerary.email}}</strong>. It’s in Your itineraries as soon as you sign in.</p>
<p><a href="{{itinerary.link}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Make your account</a></p>
{{/if}}
<p>Questions? Reply to this email and it goes to {{itinerary.sharerName}}.</p>`,
  },
  {
    kind: 'contact',
    name: 'Contact form message',
    when: 'To Travel HQ support when someone sends the contact form. Replying answers them.',
    groups: ['contact'],
    subject: 'Contact form: {{contact.topic}}, from {{contact.name}}',
    body: `<h2 style="margin:0 0 4px;font-size:20px;">New message from {{contact.name}}</h2>
<p style="margin:0 0 16px;color:#4A5568;">Topic: {{contact.topic}}</p>
<div style="border-left:4px solid #F2B33D;background:#F3F6F5;border-radius:8px;padding:12px 16px;white-space:pre-wrap;">{{contact.message}}</div>
<p style="margin-top:20px;"><a href="mailto:{{contact.email}}" style="display:inline-block;background:#5A2D91;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;">Reply to {{contact.name}}</a></p>
<p style="font-size:14px;color:#4A5568;">Or just reply to this email: it goes to {{contact.email}}.</p>`,
  },
]

export const emailKind = (kind: string): EmailKind | undefined =>
  EMAIL_KINDS.find((k) => k.kind === kind)

/** Who the Emails page's preview is written to: fictional, on a fictional trip. */
export type PreviewGuest = 'can_pay' | 'not_yet' | 'waitlisted'

/** The sample for a preview, with only the groups this email has (so a contact email has no trip). */
export function sampleFor(k: EmailKind, guest: PreviewGuest): EmailContext {
  const all = sampleContext(guest)
  const groups = Object.fromEntries(k.groups.map((g) => [g, all[g]])) as EmailContext
  // A payment reminder's sample is the second of three payments; any other reminder's, a key date.
  if (groups.reminder && k.groups.includes('paymentDetails'))
    groups.reminder = {
      ...groups.reminder,
      label: 'Payment 2 of 3',
      paymentDue: true,
      amountDue: '$800',
    }
  // The owner's email about a question comes before any answer, and leads to Trip Control.
  if (groups.question && k.kind === 'question_asked')
    groups.question = {
      ...groups.question,
      askerName: 'Dana Reyes',
      answer: '',
      link: 'https://travel-hq.app/organize/sample/control',
    }
  // The gift emails (issue #124): Nia covered Dana's spot.
  if (k.kind.startsWith('gift_')) {
    if (groups.guest)
      groups.guest = {
        ...groups.guest,
        giftFrom: 'Nia',
        status: 'Accepted',
        accepted: true,
        canPay: true,
        waitlisted: false,
      }
    if (groups.paymentDetails)
      groups.paymentDetails = {
        ...groups.paymentDetails,
        gift: '$1,200',
        total: '$0',
        left: '$0',
        dueNow: '$0',
      }
  }
  // Only the emails about someone signing a traveler up name who signed.
  if (groups.guest && k.kind.startsWith('signed_up_'))
    groups.guest = { ...groups.guest, signedBy: 'Marcus Reyes', signedByFirstName: 'Marcus' }
  return k.stopLink ? { ...groups, stopLink: all.stopLink } : groups
}

export function sampleContext(guest: PreviewGuest): Required<EmailContext> {
  return {
    trip: {
      name: 'Aruba Crew Getaway 2028',
      destination: 'Aruba',
      startDate: 'Mar 3, 2028',
      endDate: 'Mar 8, 2028',
      dates: 'Mar 3 – 8, 2028',
      organizerName: 'Nia',
      description: 'Five days at an all-inclusive resort on Eagle Beach.',
      pricePerPerson: '$1,200',
      installmentCount: 3,
      paysFirst: false,
      collectsPayments: true,
      pageLink: 'https://travel-hq.app/t/aruba-2028',
      joinLink: 'https://travel-hq.app/t/aruba-2028/join',
      highlights: [
        { title: 'All-inclusive', detail: 'Food and drinks covered' },
        { title: 'Eagle Beach', detail: 'Steps from the water' },
      ],
      keyDates: [
        { date: 'Jan 5, 2028', label: 'Final payment due' },
        { date: 'Feb 1, 2028', label: 'Book your flight' },
      ],
    },
    guest: {
      firstName: 'Dana',
      lastName: 'Reyes',
      fullName: 'Dana Reyes',
      email: 'dana.reyes@example.com',
      phone: '(555) 010-0142',
      status: guest === 'can_pay' ? 'Accepted' : 'Signed',
      accepted: guest === 'can_pay',
      canPay: guest === 'can_pay',
      waitlisted: guest === 'waitlisted',
      room: '',
      signedBy: '',
      signedByFirstName: '',
      giftFrom: '',
    },
    reminder: {
      label: 'Book your flight',
      date: 'Feb 1, 2028',
      when: 'in 1 week',
      paymentDue: false,
      amountDue: '',
    },
    stopLink: 'https://travel-hq.app/stop/sample',
    payment: {
      amount: '$400',
      sentOn: 'Nov 3, 2027',
      method: 'Zelle',
      reason:
        'Nothing came through on Zelle under your name. Can you check it went to (555) 010-0199?',
    },
    request: {
      from: 'Nia',
      title: 'Pickup details',
      note: 'We’re sending vans from the airport. Tell us where and when to get you.',
      dueDate: 'Feb 1',
      questionCount: 3,
    },
    announcement: {
      from: 'Nia',
      body: 'The resort sent our room list. Check-in is 3 PM on Mar 3, and the airport shuttle leaves at 1 PM.\nPack something white for the beach dinner on the last night!',
    },
    question: {
      tripName: 'Aruba Crew Getaway 2028',
      askerName: 'Dana',
      question: 'Is there an airport shuttle, or should I book a taxi?',
      answer:
        'The resort shuttle meets every flight on Mar 3. Look for the sign with our group name.',
      private: false,
      link: 'https://travel-hq.app/t/aruba-2028',
    },
    change: {
      tripName: 'Aruba Crew Getaway 2028',
      firstName: 'Dana',
      request: 'Can I move to the ocean-view room with Kendra? Happy to pay the difference.',
      reply: 'Done! You’re in the ocean-view room now. The $150 difference is on your balance.',
      done: true,
      link: 'https://travel-hq.app/t/aruba-2028',
    },
    interest: {
      firstName: 'Dana',
      tripName: 'Aruba Crew Getaway 2028',
      dates: 'Mar 3 – 8, 2028',
      organizerName: 'Nia',
      link: 'https://travel-hq.app/t/aruba-2028/join',
      closes: 'Fri, Feb 4 at 5:00 PM AST',
    },
    peopleInvite: {
      firstName: 'Dana',
      organizerName: 'Nia Brooks',
      tripName: 'Tulum 40th',
      dates: 'Jun 12 – 19, 2027',
      link: 'https://travel-hq.app/t/tulum-40th-2027',
      pastTripName: 'Aruba Crew Getaway 2028',
    },
    join: {
      firstName: 'Dana',
      tripName: 'Aruba Crew Getaway 2028',
      dates: 'Mar 3 – 8, 2028',
      organizerName: 'Nia',
      link: 'https://travel-hq.app/t/aruba-2028/join',
    },
    alert: {
      firstName: 'Nia',
      count: 3,
      single: false,
      trips: [
        {
          name: 'Aruba Crew Getaway 2028',
          summary: '2 payments to confirm, 1 guest to accept.',
          link: 'https://travel-hq.app/organize/sample/control',
        },
      ],
      link: 'https://travel-hq.app/organize',
      windowHours: 4,
    },
    vendor: {
      firstName: 'Nia',
      tripName: 'Aruba Crew Getaway 2028',
      payee: 'Island Ferries',
      description: 'Vehicle tickets for the ferry',
      amount: '$480',
      dueDate: 'Feb 10, 2028',
      when: 'in 1 week',
      dueToday: false,
      link: 'https://travel-hq.app/organize/sample/control',
    },
    organizerDate: {
      firstName: 'Nia',
      tripName: 'Aruba Crew Getaway 2028',
      label: 'Send rooming list to the villa',
      date: 'Feb 10, 2028',
      when: 'in 1 week',
      link: 'https://travel-hq.app/organize/sample/control',
    },
    dropOut: { paid: '$750', kept: '$300', refund: '$450', gifted: false },
    giftClaimed: {
      firstName: 'Nia',
      guestName: 'Marcus Reed',
      giverName: 'Nia',
      tripName: 'Aruba Crew Getaway 2028',
      link: 'https://travel-hq.app/organize/sample/control',
    },
    addOn: {
      firstName: 'Nia',
      guestName: 'Marcus Reed',
      name: 'Boat day',
      price: '$85',
      tripName: 'Aruba Crew Getaway 2028',
      link: 'https://travel-hq.app/organize/sample/control',
    },
    help: {
      firstName: 'Nia',
      question: 'Can a guest pay for their roommate who signed up on their own?',
      answer:
        'Yes. Open the roommate’s Details on Trip Control, tap Change next to “Sign-up and payments handled by” and pick who pays for them.',
      link: 'https://travel-hq.app/organize',
    },
    itinerary: {
      sharerName: 'Nia Brooks',
      title: 'Aruba, 5 days',
      days: '5 days',
      managed: false,
      email: 'dana.reyes@example.com',
      signedUp: true,
      link: 'https://travel-hq.app/organize/itineraries',
    },
    contact: {
      name: 'Dana Reyes',
      email: 'dana.reyes@example.com',
      topic: 'Help with a trip',
      message:
        'Hi! I joined the Aruba trip but picked the wrong room.\nCan the organizer change it, or do I?',
    },
    invite: {
      tripName: 'Aruba Crew Getaway 2028',
      destination: 'Aruba',
      dates: 'Mar 3 – 8, 2028',
      inviterName: 'Nia Brooks',
      role: 'organizer',
      isOwner: false,
      email: 'dana.reyes@example.com',
      signedUp: false,
      link: 'https://travel-hq.app/sign-up',
    },
    deletion: {
      eraseDate: 'Nov 29, 2026',
      agreement:
        'Trip agreement: Aruba Crew Getaway 2028\n\nThis agreement is between Nia (the organizer) and Dana Reyes (the guest)…',
      signedName: 'Dana Reyes',
      signedOn: 'Oct 21, 2026',
      payments: [
        { date: 'Oct 22, 2026', amount: '$400', how: 'Zelle', status: 'confirmed' },
        { date: 'Dec 1, 2026', amount: '$400', how: 'Cash App', status: 'reported' },
      ],
    },
    paymentDetails: {
      methods: [
        { name: 'Zelle', handle: '(555) 010-0199', note: 'Put "Aruba" and your name in the memo.' },
        { name: 'Cash App', handle: '$NiaTrips', note: '' },
      ],
      oneMethod: false,
      toOrganizer: true,
      nextPayment: 1,
      instructions: '',
      receiptsEmail: 'aruba-2028@receipts.travel-hq.app',
      receiptToForward: 'Zelle or Cash App email',
      price: '$1,200',
      adjustments: '',
      gift: '',
      total: '$1,200',
      firstPayment: '$400',
      firstDue: 'Nov 15, 2027',
      plan: [
        { date: 'Nov 15, 2027', amount: '$400', way: '', paidTo: '' },
        { date: 'Dec 15, 2027', amount: '$400', way: '', paidTo: '' },
        { date: 'Jan 15, 2028', amount: '$400', way: '', paidTo: '' },
      ],
      onePayment: false,
      datesSet: true,
      deposit: true,
      depositKept: false,
      paid: '$0',
      pending: '$0',
      left: '$1,200',
      dueNow: '$400',
      installmentCount: 3,
    },
  }
}
