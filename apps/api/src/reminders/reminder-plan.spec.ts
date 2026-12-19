import {
  DEFAULT_TRIP_OPTIONS,
  lateActions,
  latePayments,
  owedBy,
  paymentPlan,
  type Guest,
  type GuestTerms,
  type OrganizerTrip,
} from '../trips/trip-types'
import {
  howLate,
  howSoon,
  isDue,
  isLateKey,
  joinNudgeDue,
  lastLateEmails,
  mayEmailLate,
  organizerDateReminders,
  remindersFor,
  vendorReminder,
} from './reminder-plan'

// Which reminders go out, when, to whom, and what a payment reminder asks for.
const terms = (over: Partial<GuestTerms> = {}): GuestTerms => ({
  priceCents: 1200,
  installmentCount: 3,
  startDate: 's',
  endDate: 'e',
  refundTerms: 'r',
  firstInstallmentCents: 600,
  paidCents: 0,
  pendingCents: 0,
  adjustmentCents: 0,
  giftCents: 0,
  balanceCents: 1200,
  schedule: paymentPlan(1200, 3, 600, ['2027-01-01', '2027-02-01', '2027-03-01']),
  ...over,
})

const guest = (id: string, over: Partial<Guest> = {}): Guest =>
  ({
    id,
    firstName: id,
    lastName: 'X',
    status: 'approved',
    waitlistedAt: null,
    offeredAt: null,
    terms: terms(),
    ...over,
  }) as Guest

const trip = {
  joinMode: 'accept_first' as const,
  paymentDueDates: ['2027-01-15', '2027-02-15', '2027-03-15'],
  paymentReminderDays: 7 as number | null,
  keyDates: [
    { date: '2027-02-10', label: 'Book your flight', remindDaysBefore: 14 },
    { date: '2027-02-20', label: 'Arrive' },
  ],
  options: DEFAULT_TRIP_OPTIONS,
}

const keys = (list: ReturnType<typeof remindersFor>) =>
  list.map((x) => `${x.guest.id} ${x.reminder.key} ${x.reminder.sendOn}`)

describe('remindersFor', () => {
  it('reminds each guest of the payments in the plan they signed, and accepted guests of key dates', () => {
    expect(keys(remindersFor(trip, [guest('dana')], () => false))).toEqual([
      'dana payment:1:2027-01-01 2026-12-25',
      'dana payment:1:2027-01-01:due 2027-01-01',
      'dana payment:2:2027-02-01 2027-01-25',
      'dana date:2027-02-10:Book your flight 2027-01-27',
      'dana payment:2:2027-02-01:due 2027-02-01',
      'dana payment:3:2027-03-01 2027-02-22',
      'dana payment:3:2027-03-01:due 2027-03-01',
    ])
  })

  it('sends one reminder, not two, when the organizer picked “On the day” (issue #170)', () => {
    expect(
      keys(remindersFor({ ...trip, paymentReminderDays: 0 }, [guest('dana')], () => false)).filter(
        (k) => k.includes('payment:1')
      )
    ).toEqual(['dana payment:1:2027-01-01 2027-01-01'])
  })

  it('nudges a guest a day and a week after a due date when late nudges are on, reminders or not (issue #170)', () => {
    const nudging = {
      ...trip,
      paymentReminderDays: null,
      options: { ...DEFAULT_TRIP_OPTIONS, lateNudges: true },
    }
    const list = remindersFor(nudging, [guest('kendra')], () => false).filter(
      (x) => x.reminder.kind === 'late' && x.reminder.date === '2027-01-01'
    )
    expect(list.map((x) => [x.reminder.key, x.reminder.sendOn, x.reminder.until])).toEqual([
      ['payment:1:2027-01-01:late1', '2027-01-02', '2027-01-07'],
      ['payment:1:2027-01-01:late7', '2027-01-08', '2027-01-14'],
    ])
    expect(list[0].owedCents).toBe(600)
    // Late, not a second nudge: the first one's window closes the day before the second's opens.
    const [first, second] = list.map((x) => x.reminder)
    expect(isDue(first, new Date('2027-01-07T15:00:00Z'))).toBe(true)
    expect(isDue(first, new Date('2027-01-08T15:00:00Z'))).toBe(false)
    expect(isDue(second, new Date('2027-01-14T15:00:00Z'))).toBe(true)
    expect(isDue(second, new Date('2027-01-15T15:00:00Z'))).toBe(false)
    const payments = (t: typeof nudging, g: Guest) =>
      remindersFor(t, [g], () => false).filter((x) => x.reminder.kind !== 'date')
    // Off, as on trips made before nudges existed: none.
    expect(payments({ ...nudging, options: DEFAULT_TRIP_OPTIONS }, guest('kendra'))).toEqual([])
    // Paid or said they paid: none.
    expect(payments(nudging, guest('kendra', { terms: terms({ pendingCents: 1200 }) }))).toEqual([])
  })

  it('sends guests no reminder for a key date only organizers see (issue #117)', () => {
    const withTask = {
      ...trip,
      paymentReminderDays: null,
      keyDates: [
        ...trip.keyDates,
        {
          date: '2027-02-05',
          label: 'Send rooming list',
          remindDaysBefore: 7,
          organizersOnly: true,
        },
      ],
    }
    expect(keys(remindersFor(withTask, [guest('dana')], () => false))).toEqual([
      'dana date:2027-02-10:Book your flight 2027-01-27',
    ])
  })

  it('sends an organizer going on their own trip key dates, never payment reminders (issue #53)', () => {
    const me = guest('org', {
      organizer: true,
      terms: terms({ priceCents: 0, adjustmentCents: 23500 }),
    })
    expect(keys(remindersFor(trip, [me], () => false))).toEqual([
      'org date:2027-02-10:Book your flight 2027-01-27',
    ])
  })

  it('sends no payment reminder to someone removed as an organizer until they sign (2026-12-10)', () => {
    const tiane = guest('tiane', {
      mustSign: true,
      terms: terms({ priceCents: 0, adjustmentCents: 25000 }),
    })
    expect(keys(remindersFor(trip, [tiane], () => false))).toEqual([
      'tiane date:2027-02-10:Book your flight 2027-01-27',
    ])
  })

  it('uses the trip’s dates for a guest who signed before plans had dates', () => {
    const old = guest('old', { terms: terms({ schedule: paymentPlan(1200, 3, null, []) }) })
    expect(
      remindersFor({ ...trip, paymentReminderDays: 0 }, [old], () => false)
        .filter((x) => x.reminder.kind === 'payment')
        .map((x) => x.reminder.date)
    ).toEqual(trip.paymentDueDates)
  })

  it('skips payments already covered, guests who can’t pay yet, the turned down and those who stopped updates', () => {
    const paidTwo = guest('paid', { terms: terms({ paidCents: 600, pendingCents: 300 }) })
    expect(
      keys(remindersFor(trip, [paidTwo], () => false)).filter((k) => k.includes('payment'))
    ).toEqual(['paid payment:3:2027-03-01 2027-02-22', 'paid payment:3:2027-03-01:due 2027-03-01'])
    // Accept first: someone waiting can't pay yet, and gets no key date reminder either.
    expect(remindersFor(trip, [guest('wait', { status: 'interested' })], () => false)).toEqual([])
    expect(remindersFor(trip, [guest('no', { status: 'declined' })], () => false)).toEqual([])
    expect(remindersFor(trip, [guest('quiet')], (g) => g.id === 'quiet')).toEqual([])
  })

  it('on a pay-first trip reminds a guest still waiting about payments, not key dates', () => {
    const list = remindersFor(
      { ...trip, joinMode: 'pay_first' },
      [guest('wait', { status: 'interested' })],
      () => false
    )
    expect(list.map((x) => x.reminder.kind)).toEqual(Array(6).fill('payment'))
  })

  it('sends nothing for payments when payment reminders are off', () => {
    expect(
      remindersFor({ ...trip, paymentReminderDays: null }, [guest('dana')], () => false).map(
        (x) => x.reminder.kind
      )
    ).toEqual(['date'])
  })
})

describe('latePayments', () => {
  const late = (guests: Guest[], now: string) =>
    latePayments(
      {
        guests,
        joinMode: 'accept_first',
        paymentDueDates: [],
        collectsPayments: true,
        timeZone: 'America/New_York',
        endDate: '2027-03-20',
      } as Pick<
        OrganizerTrip,
        'guests' | 'joinMode' | 'paymentDueDates' | 'collectsPayments' | 'timeZone' | 'endDate'
      >,
      new Date(now)
    ).map((l) => `${l.guest.id} ${l.n}/${l.count} ${l.dueOn} ${l.owedCents}`)

  it('lists a guest from the day after a missed due date, on the trip’s clock, with what they owe by then', () => {
    // 11 PM Jan 1 in New York is still the due date: not late yet.
    expect(late([guest('kendra')], '2027-01-02T04:00:00Z')).toEqual([])
    expect(late([guest('kendra')], '2027-01-02T06:00:00Z')).toEqual(['kendra 1/3 2027-01-01 600'])
    // Two dates missed: the latest one, with everything owed by it.
    expect(late([guest('kendra')], '2027-02-03T12:00:00Z')).toEqual(['kendra 2/3 2027-02-01 900'])
    // Once the trip is over: none.
    expect(late([guest('kendra')], '2027-03-22T12:00:00Z')).toEqual([])
  })

  it('leaves out guests who paid or said they paid, organizers going, the unsigned and the turned down', () => {
    const now = '2027-01-05T12:00:00Z'
    expect(
      late(
        [
          guest('paid', { terms: terms({ paidCents: 600 }) }),
          guest('said', { terms: terms({ pendingCents: 600 }) }),
          guest('org', { organizer: true }),
          guest('must', { mustSign: true }),
          guest('no', { status: 'declined' }),
          guest('waiting', { status: 'interested' }),
          guest('unsigned', { terms: null }),
          guest('kendra'),
        ],
        now
      )
    ).toEqual(['kendra 1/3 2027-01-01 600'])
  })
})

describe('howLate', () => {
  it('says how long ago a due date was', () => {
    expect(howLate('2027-01-01', '2027-01-02')).toBe('1 day')
    expect(howLate('2027-01-01', '2027-01-08')).toBe('7 days')
  })
})

describe('owedBy', () => {
  it('asks for the plan’s installments so far, less what was paid or reported, and everything at the end', () => {
    expect(owedBy(terms(), 1)).toBe(600)
    expect(owedBy(terms({ paidCents: 500 }), 2)).toBe(400)
    expect(owedBy(terms({ paidCents: 900, adjustmentCents: 100 }), 3)).toBe(400)
    expect(owedBy(terms({ paidCents: 1200 }), 3)).toBe(0)
  })
})

describe('isDue', () => {
  const r = {
    key: 'k',
    kind: 'date' as const,
    date: '2027-02-10',
    sendOn: '2027-02-03',
    label: 'x',
  }
  it('goes out from the morning of its day until its date has passed', () => {
    expect(isDue(r, new Date('2027-02-03T13:59:00Z'))).toBe(false)
    expect(isDue(r, new Date('2027-02-03T14:00:00Z'))).toBe(true)
    expect(isDue(r, new Date('2027-02-10T23:00:00Z'))).toBe(true)
    expect(isDue(r, new Date('2027-02-11T09:00:00Z'))).toBe(false)
  })
})

describe('howSoon', () => {
  it('says how soon in words', () => {
    expect(howSoon('2027-02-10', '2027-02-10')).toBe('today')
    expect(howSoon('2027-02-10', '2027-02-09')).toBe('tomorrow')
    expect(howSoon('2027-02-10', '2027-02-03')).toBe('in 1 week')
    expect(howSoon('2027-02-10', '2027-02-07')).toBe('in 3 days')
  })
})

describe('vendorReminder', () => {
  const e = (extra: Partial<Parameters<typeof vendorReminder>[0]> = {}) => ({
    paidOn: null,
    dueOn: '2027-03-10',
    remindedEarlyFor: null,
    remindedDueFor: null,
    ...extra,
  })
  const at = (iso: string) => new Date(iso)

  it('reminds a week before, from that morning, and again the morning it’s due', () => {
    expect(vendorReminder(e(), at('2027-03-03T13:00:00Z'))).toBeNull()
    expect(vendorReminder(e(), at('2027-03-03T14:00:00Z'))).toBe('early')
    expect(vendorReminder(e(), at('2027-03-10T13:00:00Z'))).toBeNull()
    expect(vendorReminder(e(), at('2027-03-10T14:00:00Z'))).toBe('due')
    expect(vendorReminder(e(), at('2027-03-11T14:00:00Z'))).toBeNull()
  })

  it('sends each once per due date, and asks again when the date moves', () => {
    const sent = e({ remindedEarlyFor: '2027-03-10' })
    expect(vendorReminder(sent, at('2027-03-05T15:00:00Z'))).toBeNull()
    expect(vendorReminder({ ...sent, dueOn: '2027-03-12' }, at('2027-03-05T15:00:00Z'))).toBe(
      'early'
    )
    expect(
      vendorReminder(e({ remindedDueFor: '2027-03-10' }), at('2027-03-10T15:00:00Z'))
    ).toBeNull()
  })

  it('sends the early one at once for a payment added inside the week, and nothing once paid', () => {
    expect(vendorReminder(e(), at('2027-03-08T15:00:00Z'))).toBe('early')
    expect(vendorReminder(e({ paidOn: '2027-03-01' }), at('2027-03-10T15:00:00Z'))).toBeNull()
    expect(vendorReminder(e({ dueOn: null }), at('2027-03-10T15:00:00Z'))).toBeNull()
  })
})

describe('organizerDateReminders', () => {
  it('plans one reminder for each date only organizers see that has one (issue #117)', () => {
    expect(
      organizerDateReminders([
        {
          date: '2027-02-05',
          label: 'Send rooming list',
          remindDaysBefore: 7,
          organizersOnly: true,
        },
        { date: '2027-02-06', label: 'Book the chef', organizersOnly: true },
        { date: '2027-02-10', label: 'Book your flight', remindDaysBefore: 14 },
      ])
    ).toEqual([
      {
        key: 'date:2027-02-05:Send rooming list',
        kind: 'date',
        date: '2027-02-05',
        sendOn: '2027-01-29',
        label: 'Send rooming list',
      },
    ])
  })
})

describe('join nudges (issue #176)', () => {
  const started = new Date('2027-01-04T22:00:00Z')
  const at = (iso: string) => new Date(iso)
  it('is due 2 days after someone started, in the morning, and a week after', () => {
    expect(joinNudgeDue(started, 0, at('2027-01-06T13:59:00Z'))).toBeNull()
    expect(joinNudgeDue(started, 0, at('2027-01-06T14:00:00Z'))).toBe(1)
    expect(joinNudgeDue(started, 1, at('2027-01-08T14:00:00Z'))).toBeNull()
    expect(joinNudgeDue(started, 1, at('2027-01-11T14:00:00Z'))).toBe(2)
    expect(joinNudgeDue(started, 2, at('2027-01-12T14:00:00Z'))).toBeNull()
  })
  it('sends the first late, but never both, and none once both windows passed', () => {
    expect(joinNudgeDue(started, 0, at('2027-01-10T15:00:00Z'))).toBe(1)
    expect(joinNudgeDue(started, 0, at('2027-01-12T15:00:00Z'))).toBe(2)
    expect(joinNudgeDue(started, 0, at('2027-01-18T15:00:00Z'))).toBeNull()
  })
})

describe("one late payment email every 24 hours (owner's decision, 2026-12-19)", () => {
  it('counts the scheduled late emails and Nudge, never a key date that says "late"', () => {
    expect(isLateKey('payment:1:2027-01-15:late1')).toBe(true)
    expect(isLateKey('payment:1:2027-01-15:late7')).toBe(true)
    expect(isLateKey('nudge:1:2027-01-15:2027-01-16')).toBe(true)
    expect(isLateKey('payment:1:2027-01-15:due')).toBe(false)
    expect(isLateKey('date:2027-03-01:late checkout')).toBe(false)
  })

  it('keeps the latest late email per guest', () => {
    const last = lastLateEmails([
      {
        guestId: 'kendra',
        key: 'payment:1:2027-01-15:late1',
        sentAt: new Date('2027-01-16T14:00:00Z'),
      },
      {
        guestId: 'kendra',
        key: 'nudge:1:2027-01-15:2027-01-17',
        sentAt: new Date('2027-01-17T23:58:00Z'),
      },
      {
        guestId: 'kendra',
        key: 'payment:1:2027-01-15:due',
        sentAt: new Date('2027-01-18T14:00:00Z'),
      },
      { guestId: 'marcus', key: 'payment:2:2027-02-15', sentAt: new Date('2027-02-12T14:00:00Z') },
    ])
    expect(last.get('kendra')).toEqual(new Date('2027-01-17T23:58:00Z'))
    expect(last.has('marcus')).toBe(false)
  })

  it('waits a full 24 hours, across midnight UTC too', () => {
    // Nudged at 6:58 PM in New York; 7:02 PM is a new UTC day but not a new 24 hours.
    const last = new Date('2027-01-17T23:58:00Z')
    expect(mayEmailLate(last, new Date('2027-01-18T00:02:00Z'))).toBe(false)
    expect(mayEmailLate(last, new Date('2027-01-18T23:57:00Z'))).toBe(false)
    expect(mayEmailLate(last, new Date('2027-01-18T23:58:00Z'))).toBe(true)
    expect(mayEmailLate(undefined, new Date('2027-01-18T00:02:00Z'))).toBe(true)
  })
})

describe("lateActions (owner's decision, 2026-12-19)", () => {
  const trip = (lateEmailedAt: Record<string, string>) => ({
    guests: [guest('kendra'), guest('marcus')],
    joinMode: 'accept_first' as const,
    paymentDueDates: [],
    collectsPayments: true,
    timeZone: 'America/New_York',
    endDate: '2027-03-20',
    lateEmailedAt,
  })
  const ids = (t: ReturnType<typeof trip>, now: string) =>
    lateActions(t, new Date(now)).map((l) => l.guest.id)

  it('leaves out a guest emailed about it in the last 24 hours, and brings them back after', () => {
    const t = trip({ kendra: '2027-01-05T15:00:00Z' })
    expect(ids(t, '2027-01-06T14:59:00Z')).toEqual(['marcus'])
    expect(ids(t, '2027-01-06T15:00:00Z')).toEqual(['kendra', 'marcus'])
    expect(ids(trip({}), '2027-01-06T12:00:00Z')).toEqual(['kendra', 'marcus'])
  })
})
