import type { Guest, JoinMode } from '@cc/types'

/**
 * The sign-up line: guests whose spot is paid first, in the order their payments covered it, then guests with a
 * payment reported or confirmed (by when they joined), then everyone else, and the turned down last. First come,
 * first served; no ties to break, because two confirmations never share an instant. The waitlist comes after, in the
 * order guests joined it.
 */
export function signupOrder(guests: Guest[]): Guest[] {
  const rank = (g: Guest) =>
    g.status === 'declined'
      ? 4
      : g.status === 'interested' && g.waitlistedAt && !g.offeredAt
        ? 3
        : g.spotPaidAt
          ? 0
          : g.payments.some((p) => p.status === 'reported' || p.status === 'confirmed')
            ? 1
            : 2
  const key = (g: Guest) => g.spotPaidAt ?? g.waitlistedAt ?? g.createdAt
  return [...guests].sort((a, b) => rank(a) - rank(b) || key(a).localeCompare(key(b)))
}

/** What guests read by the sign-up button when the organizer hasn't written their own lines. */
export function defaultSignupNote(
  organizerName: string,
  joinMode: JoinMode,
  collectsPayments = true
): string {
  const o = organizerName || 'the host'
  // No payments, no agreement (issue #153).
  if (!collectsPayments)
    return joinMode === 'accept_first'
      ? `Join, and once ${o} accepts you, you’re on your way.`
      : 'Join while spots last, and you’re on your way.'
  return joinMode === 'accept_first'
    ? `Sign the trip agreement, and once ${o} accepts you, you’re on your way.`
    : 'Sign the trip agreement, make your first payment, and you’re on your way.'
}

// The waitlist and when joining goes to it: shared with the API (packages/types).
export { waitlist, waitlisting } from '@cc/types'
