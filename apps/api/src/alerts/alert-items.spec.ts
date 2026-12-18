import type { Guest, OrganizerTrip, Payment } from '../trips/trip-types'
import { alertItems, summary } from './alert-items'

// Which of Trip Control's Actions an organizer is emailed about, and how the email says it.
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
const pay = (id: string, transferId: string | null = null): Payment => ({
  id,
  guestPaymentAmount: 500,
  receivedPaymentAmount: null,
  method: 'Zelle',
  methodKind: 'zelle',
  sentOn: '2026-10-20',
  note: '',
  status: 'reported',
  loggedBy: 'guest',
  paidByName: '',
  transferId,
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
    id: 'T1',
    joinMode: 'accept_first',
    maxGuests: null,
    waitlistBufferPercent: 10,
    guests,
    receipts: { address: null, email: null, domain: null, on: false, unmatched: [] },
    questionsWaiting: 0,
    changeRequestsOpen: [],
    expensesDue: [],
    gifts: [],
    ...extra,
  }) as OrganizerTrip

describe('organizer alert items', () => {
  it('names guests to accept, payments, receipts and email problems, one per action', () => {
    const t = trip(
      [
        guest('a'),
        guest('b', { status: 'approved', payments: [pay('p1', 'tr1')] }),
        guest('c', { status: 'approved', payments: [pay('p2', 'tr1')] }),
        guest('d', { status: 'approved', emailProblem: 'bounced' }),
      ],
      {
        receipts: {
          address: null,
          email: null,
          domain: null,
          on: true,
          unmatched: [{ id: 'r1' }],
        } as unknown as OrganizerTrip['receipts'],
      }
    )
    expect(alertItems(t)).toEqual([
      { key: 'a-accept', kind: 'accept' },
      // One transfer for two travelers is one action.
      { key: 'tr1', kind: 'payment' },
      { key: 'd-email', kind: 'email' },
      { key: 'r1', kind: 'receipt' },
    ])
  })

  it('leaves out a room’s new price, which the organizer changed, and questions, which have their own email', () => {
    const t = trip([guest('a', { status: 'approved', roomPriceDiffCents: 5000 })], {
      questionsWaiting: 2,
    })
    expect(alertItems(t)).toEqual([])
  })

  it('leaves out vendor payments, which have their own reminders', () => {
    const due = {
      id: 'x1',
      payee: 'V',
      description: '',
      amountCents: 100,
      paidOn: null,
      dueOn: '2000-01-01',
      createdAt: at,
    }
    expect(alertItems(trip([], { expensesDue: [due] }))).toEqual([])
  })

  it('names each open trip change request, and counts them in the sentence', () => {
    const t = trip([], { changeRequestsOpen: ['c1', 'c2'] })
    expect(alertItems(t)).toEqual([
      { key: 'c1', kind: 'change' },
      { key: 'c2', kind: 'change' },
    ])
    expect(summary(alertItems(t))).toBe('2 trip change requests.')
  })

  it('names a spot that opened for the waitlist once, for the trip', () => {
    const t = trip([guest('w', { waitlistedAt: at })], { maxGuests: 4 })
    expect(alertItems(t)).toEqual([{ key: 'T1-spot', kind: 'spot' }])
  })

  it('says what’s new in one sentence, most pressing first', () => {
    expect(
      summary([
        { key: '1', kind: 'accept' },
        { key: '2', kind: 'payment' },
        { key: '3', kind: 'payment' },
      ])
    ).toBe('2 payments to confirm, 1 guest to accept.')
    expect(summary([{ key: 's', kind: 'spot' }])).toBe(
      '1 spot open to offer someone on the waitlist.'
    )
  })

  it('names a gift nobody claimed in a week, not a newer or claimed one (issue #124)', () => {
    const gift = (id: string, daysAgo: number, claimedAt: string | null = null) => ({
      id,
      token: `t-${id}`,
      name: 'Marcus',
      note: '',
      occasion: 'birthday' as const,
      surprise: true,
      email: null,
      giverName: 'Simone',
      createdAt: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString(),
      claimedAt,
      guestId: null,
      notesOn: true,
      notes: [],
    })
    const t = trip([], { gifts: [gift('a', 8), gift('b', 2), gift('c', 9, at)] })
    expect(alertItems(t)).toEqual([{ key: 'gift-a', kind: 'gift' }])
    expect(summary(alertItems(t))).toBe(
      '1 gift not claimed after a week (send the link again, or cancel it).'
    )
  })

  it('names a guest late on a payment once per payment they missed, until the trip ends (issue #170)', () => {
    const late = trip([guest('kendra', { status: 'approved' })], {
      collectsPayments: true,
      paymentDueDates: ['2020-01-15', '2099-02-15'],
      timeZone: 'America/New_York',
      endDate: '2099-03-01',
    })
    expect(alertItems(late)).toEqual([{ key: 'late-kendra-1', kind: 'late' }])
    expect(summary(alertItems(late))).toBe('1 guest late on a payment.')
    expect(alertItems({ ...late, endDate: '2020-02-01' })).toEqual([])
  })
})
