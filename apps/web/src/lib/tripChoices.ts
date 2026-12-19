/** The choices the trip editor offers for who gets a spot and refunds, shared with the publish checklist. */

// The refund presets organizers pick from (owner's decision, 2026-10-26: presets only, and a way to ask for others).
// The agreement's wording for each is in apps/api/src/join/agreement.ts (refundTerms).
export const REFUND_POLICIES = [
  {
    value: 'spot_filled',
    label: 'Refund only if you fill their spot',
    hint: 'If a guest drops out, they get back what the person who takes their spot pays. If nobody does, they get nothing back.',
  },
  {
    value: 'first_payment_kept',
    label: 'Keep the deposit',
    hint: 'The deposit (the first payment) isn’t refunded. Anything paid after it comes back only if you fill their spot.',
  },
] as const

// What each way of giving spots means, for the organizer choosing one (owner's decision, 2026-10-24: keep all three,
// each explained).
export const JOIN_MODES = [
  {
    value: 'accept_first',
    label: 'You accept, then they pay',
    hint: 'You pick who comes. Once a guest has signed, you accept them or turn them down, and only then do they see how to pay you. Nobody sends money without a spot. Best when you want to choose your crew.',
  },
  {
    value: 'pay_first',
    label: 'They pay, then you accept',
    hint: 'Everyone who wants in signs and pays first, then you choose. You see who’s serious, but anyone you turn down after paying gets a full refund from you.',
  },
  {
    value: 'first_come',
    label: 'First to pay gets in',
    hint: 'Spots go in the order you confirm payments arrived. You don’t choose; the money does. Best for popular trips where fairness matters more than picking. Anyone who pays after the trip fills gets a full refund from you.',
  },
] as const

/** Who gets a spot on a trip that doesn't collect payments (issue #153): nobody pays first. */
export const JOIN_MODES_NO_PAYMENTS = [
  {
    value: 'accept_first',
    label: 'You accept each guest',
    hint: 'You pick who comes. Each guest who joins waits in Actions until you accept them or turn them down.',
  },
  {
    value: 'first_come',
    label: 'First to join gets in',
    hint: 'Guests are in as soon as they join, while spots are left. After that, they go on the waitlist.',
  },
] as const
