import {
  guestActions,
  organizerDatesDue,
  tripActionCount,
  vendorPaymentsDue,
  waitlistSpotOpen,
  type Guest,
  type OrganizerTrip,
  type Payment,
} from './trip-types'

// What needs the organizer (Trip Control's Actions and the red counts), from the shared rules.
const at = '2026-10-20T15:00:00.000Z'
const terms = {
  priceCents: 1000,
  installmentCount: 2,
  startDate: 's',
  endDate: 'e',
  refundTerms: 'r',
  firstInstallmentCents: 500,
  paidCents: 0,
  pendingCents: 0,
  adjustmentCents: 0,
  giftCents: 0,
  balanceCents: 1000,
  schedule: [],
}
const pay = (id: string, status: Payment['status'], amount = 500): Payment => ({
  id,
  guestPaymentAmount: amount,
  receivedPaymentAmount: status === 'confirmed' ? amount : null,
  method: 'Zelle',
  methodKind: 'zelle',
  sentOn: '2026-10-20',
  note: '',
  status,
  loggedBy: 'guest',
  paidByName: '',
  transferId: null,
  reportedAt: at,
  decidedAt: null,
  decisionNote: '',
})
const guest = (id: string, extra: Partial<Guest> = {}): Guest => ({
  id,
  roomPriceDiffCents: 0,
  wholeRoom: false,
  organizer: false,
  mustSign: false,
  firstName: id,
  lastName: 'X',
  email: `${id}@example.com`,
  phone: '555',
  status: 'interested',
  createdAt: at,
  spotPaidAt: null,
  refundSentAt: null,
  droppedOutAt: null,
  dropOutRefundCents: null,
  waitlistedAt: null,
  offeredAt: null,
  payments: [],
  adjustments: [],
  roomId: null,
  roomNote: '',
  signedAt: at,
  terms,
  hasAccount: true,
  managedBy: null,
  emailProblem: null,
  ...extra,
})
const trip = (guests: Guest[], extra: Partial<OrganizerTrip> = {}) =>
  ({
    joinMode: 'pay_first',
    collectsPayments: true,
    maxGuests: null,
    waitlistBufferPercent: 10,
    guests,
    receipts: { address: null, email: null, domain: null, on: false, unmatched: [] },
    questionsWaiting: 0,
    changeRequestsOpen: [],
    expensesDue: [],
    keyDates: [],
    gifts: [],
    paymentDueDates: [],
    timeZone: 'America/New_York',
    endDate: '2099-12-31',
    ...extra,
  }) as OrganizerTrip

describe('what needs the organizer', () => {
  it('asks to fix an address that bounced, or to note a spam complaint, but not for a guest turned down', () => {
    const t = trip([])
    expect(guestActions(guest('a', { emailProblem: 'bounced' }), t)).toContainEqual({
      kind: 'email',
      key: 'a-email',
      problem: 'bounced',
    })
    expect(guestActions(guest('b', { emailProblem: 'complained', signedAt: null }), t)).toEqual([
      { kind: 'email', key: 'b-email', problem: 'complained' },
    ])
    expect(guestActions(guest('c', { emailProblem: 'bounced', status: 'declined' }), t)).toEqual([])
  })

  it('asks to settle a room that costs more or less than the guest signed, unless they were turned down', () => {
    const t = trip([])
    const moved = guest('a', { status: 'approved', roomPriceDiffCents: -20000 })
    expect(guestActions(moved, t)).toEqual([
      { kind: 'room_price', key: 'a-room-price', diffCents: -20000 },
    ])
    expect(guestActions({ ...moved, status: 'declined' }, t)).toEqual([])
    expect(guestActions({ ...moved, roomPriceDiffCents: 0 }, t)).toEqual([])
  })

  it('lists each reported payment, marking a short one, and a guest ready to accept', () => {
    const g = guest('a', { payments: [pay('p1', 'reported', 200)] })
    expect(guestActions(g, trip([g]))).toEqual([
      expect.objectContaining({ kind: 'payment', short: true, due: 500 }),
    ])
    const ready = guest('b', { payments: [pay('p2', 'confirmed')], spotPaidAt: at })
    expect(guestActions(ready, trip([ready])).map((a) => a.kind)).toEqual(['accept'])
  })

  it('gives the waitlist one action for the trip once a spot opens, and none to anyone on it', () => {
    const inLine = guest('in', { payments: [pay('p3', 'reported')] })
    const first = guest('first', { waitlistedAt: at })
    const later = guest('later', { waitlistedAt: '2026-10-21T00:00:00.000Z' })
    // Two spots, one guest in line who can pay: one is open.
    const open = trip([inLine, first, later], { maxGuests: 2 })
    expect(waitlistSpotOpen(open)).toBe(true)
    expect(guestActions(first, open)).toEqual([])
    expect(guestActions(later, open)).toEqual([])
    // The reported payment, plus the open spot.
    expect(tripActionCount(open)).toBe(2)
    // One spot and one guest who can pay for it: no spot to give, though the buffer still lets newcomers join.
    expect(waitlistSpotOpen(trip([inLine, first], { maxGuests: 1 }))).toBe(false)
    // Offering it is enough: the offered guest is in line for it.
    const offered = guest('first', { waitlistedAt: at, offeredAt: at })
    expect(waitlistSpotOpen(trip([offered, later], { maxGuests: 1 }))).toBe(false)
    // An accept-first trip: open while a spot isn't taken.
    const acceptFirst = { joinMode: 'accept_first' as const, maxGuests: 1 }
    expect(waitlistSpotOpen(trip([first], acceptFirst))).toBe(true)
    expect(waitlistSpotOpen(trip([guest('in', { status: 'approved' }), first], acceptFirst))).toBe(
      false
    )
    // Nobody waiting: nothing to do.
    expect(waitlistSpotOpen(trip([inLine], { maxGuests: 2 }))).toBe(false)
  })

  it('counts every action on the trip', () => {
    const t = trip([
      guest('a', { payments: [pay('p1', 'reported'), pay('p2', 'reported', 100)] }),
      guest('b', { status: 'declined', payments: [pay('p3', 'reported')] }),
    ])
    expect(tripActionCount(t)).toBe(2)
  })

  it('counts one transfer for several travelers once', () => {
    const shared = (id: string) => ({
      ...pay(id, 'reported'),
      transferId: 'tr1',
      paidByName: 'Dana R',
    })
    const t = trip([
      guest('a', { payments: [shared('p1')] }),
      guest('b', { payments: [shared('p2')] }),
    ])
    expect(guestActions(t.guests[0], t)[0].key).toBe('tr1')
    expect(tripActionCount(t)).toBe(1)
  })

  it('counts each question waiting for an answer', () => {
    expect(tripActionCount({ ...trip([]), questionsWaiting: 2 })).toBe(2)
  })

  it('counts each trip change request still open', () => {
    expect(tripActionCount({ ...trip([]), changeRequestsOpen: ['c1', 'c2'] })).toBe(2)
  })

  it('counts each vendor payment due within a week or overdue, on the trip’s own clock', () => {
    const e = (id: string, dueOn: string, paidOn: string | null = null) =>
      ({ id, payee: 'V', description: '', amountCents: 100, dueOn, paidOn, createdAt: at }) as const
    const t = trip([], {
      timeZone: 'America/New_York',
      expensesDue: [
        e('late', '2026-10-01'),
        e('soon', '2026-10-27'),
        e('later', '2026-10-28'),
        e('paid', '2026-10-21', '2026-10-19'),
      ],
    })
    const now = new Date('2026-10-20T15:00:00Z')
    expect(vendorPaymentsDue(t, now).map((x) => x.id)).toEqual(['late', 'soon'])
  })

  it('counts each date only organizers see from its reminder day until marked done (issue #117)', () => {
    const t = trip([], {
      timeZone: 'America/New_York',
      keyDates: [
        { date: '2026-10-01', label: 'Pay the chef deposit', organizersOnly: true },
        {
          date: '2026-10-25',
          label: 'Send rooming list',
          organizersOnly: true,
          remindDaysBefore: 7,
        },
        { date: '2026-10-26', label: 'Confirm boat', organizersOnly: true, remindDaysBefore: 1 },
        { date: '2026-10-27', label: 'No reminder', organizersOnly: true },
        { date: '2026-10-28', label: 'Done already', organizersOnly: true, doneOn: '2026-10-19' },
        { date: '2026-10-21', label: 'Book your flight', remindDaysBefore: 7 },
      ],
    })
    const now = new Date('2026-10-20T15:00:00Z')
    expect(organizerDatesDue(t, now).map((k) => k.label)).toEqual([
      'Pay the chef deposit',
      'Send rooming list',
      'No reminder',
    ])
  })

  it('counts each forwarded receipt waiting to be matched', () => {
    const waiting = { id: 'r1' } as OrganizerTrip['receipts']['unmatched'][number]
    const t = trip([guest('a')])
    expect(
      tripActionCount({
        ...t,
        receipts: { ...t.receipts, unmatched: [waiting, { ...waiting, id: 'r2' }] },
      })
    ).toBe(tripActionCount(t) + 2)
  })
})
