import { totalDueCents, type GuestTerms } from '../trips/trip-types'

// Moved to the shared types (issue #170), where Trip Control's late payments use it too.
export { canPay } from '../trips/trip-types'

/**
 * What a guest still owes: `left` is the price with the organizer's adjustments, less what was confirmed or is waiting
 * to be, and `dueNow` the rest of the first payment, which holds the spot (nothing once that is covered: later
 * installments have no dates yet), never more than is left.
 */
export function owed(terms: GuestTerms): { left: number; dueNow: number } {
  const counted = terms.paidCents + terms.pendingCents
  const left = Math.max(0, totalDueCents(terms) - counted)
  return { left, dueNow: Math.min(left, Math.max(0, terms.firstInstallmentCents - counted)) }
}
