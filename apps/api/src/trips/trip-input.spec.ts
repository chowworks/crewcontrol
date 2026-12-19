import { BadRequestException } from '@nestjs/common'
import { addOnsChanged } from './add-ons'
import {
  newOrganizerOnlyDates,
  parseAddOnPick,
  parseAdjustment,
  parseExpense,
  parseJoin,
  parsePaymentDecision,
  parsePaymentReport,
  parseTripInput,
  parseTripPerson,
} from './trip-input'

const valid = {
  name: ' Aruba 2028 ',
  destination: 'Palm Beach, Aruba',
  startDate: '2028-04-13',
  endDate: '2028-04-18',
  organizerName: 'Nia',
  description: '',
  costPerPersonCents: 240000,
  installmentCount: 8,
  galleryTitle: '',
  showGuestNames: false,
  paymentInstructions: '',
  published: true,
  photos: [{ url: 'https://example.com/a.jpg', caption: '' }],
  highlights: [{ title: 'All-inclusive', detail: '', icon: 'hotel' }],
  keyDates: [
    { date: '2028-03-01', label: 'Final payment' },
    { date: '2027-11-01', label: 'First installment' },
  ],
}

describe('parseTripInput', () => {
  it('takes a known time zone, New York time when none is given, and refuses a made-up one', () => {
    expect(parseTripInput(valid).timeZone).toBe('America/New_York')
    expect(parseTripInput({ ...valid, timeZone: 'America/Cancun' }).timeZone).toBe('America/Cancun')
    expect(() => parseTripInput({ ...valid, timeZone: 'Mars/Olympus' })).toThrow(
      BadRequestException
    )
  })

  it('trims text, defaults the gallery title and sorts key dates', () => {
    const input = parseTripInput(valid)
    expect(input.name).toBe('Aruba 2028')
    expect(input.galleryTitle).toBe('Photos')
    expect(input.keyDates.map((d) => d.date)).toEqual(['2027-11-01', '2028-03-01'])
  })

  it('keeps sections in order, with who sees each, and none when an older editor sends none', () => {
    expect(parseTripInput(valid).sections).toEqual([])
    const input = parseTripInput({
      ...valid,
      sections: [
        { title: ' Getting there ', body: 'Fly into AUA.', photos: [], acceptedOnly: true },
        {
          title: 'What to pack',
          body: '',
          photos: [{ url: 'https://example.com/b.jpg', caption: '' }],
        },
      ],
    })
    expect(input.sections).toEqual([
      { title: 'Getting there', body: 'Fly into AUA.', photos: [], acceptedOnly: true },
      {
        title: 'What to pack',
        body: '',
        photos: [{ url: 'https://example.com/b.jpg', caption: '' }],
        acceptedOnly: false,
      },
    ])
  })

  it('needs a section title, and caps sections and photos across the trip', () => {
    const section = { title: 'Getting there', body: '', photos: [], acceptedOnly: false }
    expect(() => parseTripInput({ ...valid, sections: [{ ...section, title: ' ' }] })).toThrow(
      BadRequestException
    )
    expect(() => parseTripInput({ ...valid, sections: Array(7).fill(section) })).toThrow(
      BadRequestException
    )
    const photo = { url: 'https://example.com/c.jpg', caption: '' }
    const six = { ...section, photos: Array(6).fill(photo) }
    // 1 trip photo + 6 sections of 6 = 37 is fine; 45 trip photos + 6 more is over 50.
    expect(parseTripInput({ ...valid, sections: Array(6).fill(six) }).sections).toHaveLength(6)
    expect(() =>
      parseTripInput({ ...valid, photos: Array(45).fill(photo), sections: [six] })
    ).toThrow(BadRequestException)
    expect(() =>
      parseTripInput({ ...valid, sections: [{ ...section, photos: Array(7).fill(photo) }] })
    ).toThrow(BadRequestException)
  })

  it('keeps a due date for each installment, and the payment reminder', () => {
    const input = parseTripInput({
      ...valid,
      installmentCount: 2,
      paymentDueDates: ['2027-11-01', '2028-01-01'],
      paymentReminderDays: 7,
    })
    expect(input.paymentDueDates).toEqual(['2027-11-01', '2028-01-01'])
    expect(input.paymentReminderDays).toBe(7)
    expect(parseTripInput(valid)).toMatchObject({
      paymentDueDates: [],
      paymentReminderDays: null,
      firstPaymentCents: null,
    })
    expect(parseTripInput({ ...valid, firstPaymentCents: 50000 }).firstPaymentCents).toBe(50000)
    // One payment is the whole price.
    expect(
      parseTripInput({ ...valid, installmentCount: 1, firstPaymentCents: 50000 }).firstPaymentCents
    ).toBeNull()
  })

  it.each([
    ['a date short', { installmentCount: 3, paymentDueDates: ['2027-11-01', '2028-01-01'] }],
    ['dates out of order', { installmentCount: 2, paymentDueDates: ['2028-01-01', '2027-11-01'] }],
    ['a date that isn’t one', { installmentCount: 1, paymentDueDates: ['soon'] }],
    ['a reminder on an odd day', { paymentReminderDays: 5 }],
    ['a first payment over the price', { firstPaymentCents: 240001 }],
  ])('refuses a payment plan with %s', (_, change) => {
    expect(() => parseTripInput({ ...valid, ...change })).toThrow(BadRequestException)
  })

  it('keeps a key date’s reminder settings only when set', () => {
    const input = parseTripInput({
      ...valid,
      keyDates: [
        { date: '2027-11-01', label: 'Ferry tickets open', remindDaysBefore: 7 },
        { date: '2028-02-01', label: 'Book flights', remindDaysBefore: null },
      ],
    })
    expect(input.keyDates).toEqual([
      { date: '2027-11-01', label: 'Ferry tickets open', remindDaysBefore: 7 },
      { date: '2028-02-01', label: 'Book flights' },
    ])
  })

  it('keeps a key date’s “Only organizers” tick only when ticked (issue #117)', () => {
    const input = parseTripInput({
      ...valid,
      keyDates: [
        { date: '2027-11-01', label: 'Send rooming list', organizersOnly: true },
        { date: '2028-02-01', label: 'Book flights', organizersOnly: false },
      ],
    })
    expect(input.keyDates).toEqual([
      { date: '2027-11-01', label: 'Send rooming list', organizersOnly: true },
      { date: '2028-02-01', label: 'Book flights' },
    ])
  })

  it('finds only the dates a save newly ticks “Only organizers” on (issue #117)', () => {
    const before = [
      { date: '2027-11-01', label: 'Send rooming list', organizersOnly: true },
      { date: '2027-11-02', label: 'Book the chef' },
    ]
    expect(newOrganizerOnlyDates(before, before)).toEqual([])
    // Unticking needs nothing; ticking another, or changing a ticked one's words, does.
    expect(newOrganizerOnlyDates(before, [before[1]])).toEqual([])
    const ticked = { date: '2027-11-02', label: 'Book the chef', organizersOnly: true }
    expect(newOrganizerOnlyDates(before, [before[0], ticked])).toEqual([ticked])
    const renamed = { date: '2027-11-01', label: 'Send the rooming list', organizersOnly: true }
    expect(newOrganizerOnlyDates(before, [renamed])).toEqual([renamed])
  })

  it.each([
    [
      'a reminder on an odd day',
      { keyDates: [{ date: '2028-01-01', label: 'x', remindDaysBefore: 5 }] },
    ],
    ['an end before the start', { endDate: '2028-04-01' }],
    ['a missing name', { name: '  ' }],
    ['an unknown icon', { highlights: [{ title: 'x', detail: '', icon: 'rocket' }] }],
    [
      'too many photos',
      { photos: Array.from({ length: 51 }, () => ({ url: '/a.jpg', caption: '' })) },
    ],
    ['a photo URL that is not a link', { photos: [{ url: 'javascript:alert(1)', caption: '' }] }],
    ['a protocol-relative photo URL', { photos: [{ url: '//evil.example/a.jpg', caption: '' }] }],
    ['a fractional price', { costPerPersonCents: 12.5 }],
  ])('rejects %s', (_label, patch) => {
    expect(() => parseTripInput({ ...valid, ...patch })).toThrow(BadRequestException)
  })
})

describe('trip options', () => {
  it('keeps a trip’s own waitlist buffer, 0 included (issue #141)', () => {
    expect(
      parseTripInput({ ...valid, options: { waitlistBufferPercent: 0 } }).options
    ).toMatchObject({ waitlistBufferPercent: 0 })
    expect(
      parseTripInput({ ...valid, options: { waitlistBufferPercent: null } }).options
        .waitlistBufferPercent
    ).toBeNull()
  })

  it('defaults every option when none are sent', () => {
    expect(parseTripInput(valid).options).toEqual({
      roomChoice: false,
      roomRequired: false,
      signupNote: '',
      vendorCosts: false,
      costSplit: 'even',
      ownPartCents: 0,
      splitGuests: null,
      confirmReceipts: false,
      waitlistBufferPercent: null,
      lateNudges: false,
      joinNudges: false,
    })
  })

  it('keeps known options, drops unknown ones, and requires a room only with room choice', () => {
    const options = { roomChoice: false, roomRequired: true, signupNote: ' Bring a towel ', x: 1 }
    expect(parseTripInput({ ...valid, options }).options).toEqual({
      roomChoice: false,
      roomRequired: false,
      signupNote: 'Bring a towel',
      vendorCosts: false,
      costSplit: 'even',
      ownPartCents: 0,
      splitGuests: null,
      confirmReceipts: false,
      waitlistBufferPercent: null,
      lateNudges: false,
      joinNudges: false,
    })
    expect(
      parseTripInput({
        ...valid,
        options: { costSplit: 'room', ownPartCents: 50000, splitGuests: 5 },
      }).options
    ).toMatchObject({ costSplit: 'room', ownPartCents: 50000, splitGuests: 5 })
  })

  it.each([
    ['a non-object', 'yes'],
    ['a non-boolean flag', { roomChoice: 'on' }],
    ['an unknown way to split the cost', { costSplit: 'guess' }],
    ['a negative part of your own', { ownPartCents: -1 }],
    ['no guests to split it among', { splitGuests: 0 }],
    ['a waitlist buffer over 100%', { waitlistBufferPercent: 101 }],
    ['a fractional waitlist buffer', { waitlistBufferPercent: 2.5 }],
    ['a waitlist buffer as text', { waitlistBufferPercent: '10' }],
  ])('rejects %s', (_label, options) => {
    expect(() => parseTripInput({ ...valid, options })).toThrow(BadRequestException)
  })
})

describe('payments', () => {
  it('keeps a custom plan’s shares, one per installment, in place of a first payment', () => {
    const plan = {
      installmentCount: 3,
      firstPaymentCents: 10000,
      paymentShares: [10000, 50000, 40000],
    }
    expect(parseTripInput({ ...valid, ...plan })).toMatchObject({
      paymentShares: [10000, 50000, 40000],
      firstPaymentCents: null,
    })
    expect(
      parseTripInput({ ...valid, installmentCount: 1, paymentShares: [1] }).paymentShares
    ).toBeNull()
    for (const paymentShares of [[1, 2], [0, 1, 2], [1.5, 1, 1], 'x'])
      expect(() => parseTripInput({ ...valid, installmentCount: 3, paymentShares })).toThrow(
        BadRequestException
      )
  })

  it('keeps payment methods: a fixed kind needs its handle, a custom one its name', () => {
    const methods = [
      { kind: 'cashapp', label: 'ignored', handle: ' $nia ' },
      { kind: 'custom', label: 'Pay in person', handle: '' },
    ]
    expect(parseTripInput({ ...valid, paymentMethods: methods }).paymentMethods).toEqual([
      { kind: 'cashapp', label: '', handle: '$nia' },
      { kind: 'custom', label: 'Pay in person', handle: '' },
    ])
    for (const bad of [
      { kind: 'zelle', label: '', handle: '' },
      { kind: 'custom', label: '', handle: 'cash' },
      { kind: 'wire', label: '', handle: 'x' },
    ])
      expect(() => parseTripInput({ ...valid, paymentMethods: [bad] })).toThrow(BadRequestException)
  })

  it('keeps which payments each way to pay is for, and needs a way for every payment (issue #154)', () => {
    const four = { ...valid, installmentCount: 4 }
    const cash = { kind: 'cashapp', label: '', handle: '$kendra' }
    const resort = { kind: 'custom', label: 'Aruba Resort', handle: 'Call (555) 010-0142' }
    expect(
      parseTripInput({
        ...four,
        paymentMethods: [
          { ...cash, usedFor: [2, 1, 2] },
          { ...resort, usedFor: [3, 4] },
        ],
      }).paymentMethods
    ).toEqual([
      { kind: 'cashapp', label: '', handle: '$kendra', usedFor: [1, 2] },
      { kind: 'custom', label: 'Aruba Resort', handle: 'Call (555) 010-0142', usedFor: [3, 4] },
    ])
    // Every payment ticked is stored as for all of them, as before.
    expect(
      parseTripInput({ ...four, paymentMethods: [{ ...cash, usedFor: [1, 2, 3, 4] }] })
        .paymentMethods
    ).toEqual([{ kind: 'cashapp', label: '', handle: '$kendra' }])
    expect(() =>
      parseTripInput({ ...four, paymentMethods: [{ ...cash, usedFor: [1, 2] }] })
    ).toThrow(/Payment 3 has no way to pay/)
    for (const usedFor of [[], [5], [0], ['1'], 'all'])
      expect(() =>
        parseTripInput({ ...four, paymentMethods: [{ ...cash, usedFor }, resort] })
      ).toThrow(BadRequestException)
  })

  it('keeps each way’s note and who gets it, and sends each payment to one place', () => {
    const three = { ...valid, installmentCount: 3 }
    const zelle = { kind: 'zelle', label: '', handle: '(555) 010-0199', note: ' Memo: Aruba ' }
    const card = { kind: 'custom', label: 'Card by phone', handle: 'Call', payee: 'Aruba Resort' }
    expect(
      parseTripInput({
        ...three,
        paymentMethods: [
          { ...zelle, usedFor: [1] },
          { ...card, usedFor: [2, 3] },
        ],
      }).paymentMethods
    ).toEqual([
      { kind: 'zelle', label: '', handle: '(555) 010-0199', note: 'Memo: Aruba', usedFor: [1] },
      {
        kind: 'custom',
        label: 'Card by phone',
        handle: 'Call',
        payee: 'Aruba Resort',
        usedFor: [2, 3],
      },
    ])
    // An empty note or payee is left out.
    expect(
      parseTripInput({ ...three, paymentMethods: [{ ...zelle, note: ' ', payee: '' }] })
        .paymentMethods
    ).toEqual([{ kind: 'zelle', label: '', handle: '(555) 010-0199' }])
    expect(() =>
      parseTripInput({ ...three, paymentMethods: [zelle, { ...card, usedFor: [2, 3] }] })
    ).toThrow(/Payment 2 goes to more than one place/)
  })

  it('takes a payment report only when the guest certifies it', () => {
    const report = { guestPaymentAmount: 50000, methodIndex: 0, sentOn: '2026-10-24', note: ' ' }
    expect(() => parsePaymentReport(report)).toThrow(/I sent this payment/)
    expect(parsePaymentReport({ ...report, certified: true })).toEqual({
      ...report,
      note: '',
      certified: true,
    })
    expect(() => parsePaymentReport({ ...report, certified: true, guestPaymentAmount: 0 })).toThrow(
      BadRequestException
    )
  })

  it('reads who one payment covers, with each one’s share', () => {
    const report = {
      guestPaymentAmount: 60000,
      methodIndex: 0,
      sentOn: '2026-10-24',
      note: '',
      certified: true,
    }
    const forGuests = [
      { guestId: 'g1', amount: 30000 },
      { guestId: 'g2', amount: 30000 },
    ]
    expect(parsePaymentReport({ ...report, forGuests })).toEqual({ ...report, forGuests })
    for (const bad of [[], [{ guestId: '', amount: 1 }], [{ guestId: 'g1', amount: 0 }], 'g1'])
      expect(() => parsePaymentReport({ ...report, forGuests: bad })).toThrow(BadRequestException)
  })

  it('reads a decision, with what arrived only on a confirmation', () => {
    expect(parsePaymentDecision({ status: 'confirmed' })).toEqual({ status: 'confirmed' })
    expect(parsePaymentDecision({ status: 'confirmed', receivedPaymentAmount: 450 })).toEqual({
      status: 'confirmed',
      receivedPaymentAmount: 450,
    })
    expect(parsePaymentDecision({ status: 'not_received', receivedPaymentAmount: 450 })).toEqual({
      status: 'not_received',
    })
    // Why it didn't arrive: optional, trimmed, at most 200 characters.
    expect(parsePaymentDecision({ status: 'not_received', note: '  Never came  ' })).toEqual({
      status: 'not_received',
      note: 'Never came',
    })
    expect(() => parsePaymentDecision({ status: 'not_received', note: 'x'.repeat(201) })).toThrow(
      BadRequestException
    )
    expect(() => parsePaymentDecision({ status: 'refunded' })).toThrow(BadRequestException)
    // A transfer for several travelers: what arrived for each.
    const shares = [{ paymentId: 'p1', receivedPaymentAmount: 300 }]
    expect(parsePaymentDecision({ status: 'confirmed', shares })).toEqual({
      status: 'confirmed',
      shares,
    })
    for (const bad of [[], [{ paymentId: '', receivedPaymentAmount: 1 }], [{ paymentId: 'p1' }]])
      expect(() => parsePaymentDecision({ status: 'confirmed', shares: bad })).toThrow(
        BadRequestException
      )
    // Nothing arrived is "not received", not a confirmation of $0.
    expect(() => parsePaymentDecision({ status: 'confirmed', receivedPaymentAmount: 0 })).toThrow(
      BadRequestException
    )
  })
})

describe('parseTripPerson', () => {
  it('takes an email and a role, the email lowercased', () => {
    expect(parseTripPerson({ email: ' Dana@Example.com ', role: 'owner' })).toEqual({
      email: 'dana@example.com',
      role: 'owner',
      notify: true,
    })
    expect(
      parseTripPerson({ email: 'dana@example.com', role: 'owner', notify: false }).notify
    ).toBe(false)
  })

  it('refuses a missing email, a non-email and an unknown role', () => {
    expect(() => parseTripPerson({ email: '', role: 'organizer' })).toThrow(BadRequestException)
    expect(() => parseTripPerson({ email: 'dana', role: 'organizer' })).toThrow(BadRequestException)
    expect(() => parseTripPerson({ email: 'dana@example.com', role: 'admin' })).toThrow(
      BadRequestException
    )
  })
})

describe('parseExpense', () => {
  it('takes a payee, amount and either date, an empty date as none', () => {
    expect(
      parseExpense({
        payee: ' Seaside Rentals ',
        description: 'House deposit',
        amountCents: 250000,
        paidOn: '2026-11-02',
        dueOn: '',
      })
    ).toEqual({
      payee: 'Seaside Rentals',
      description: 'House deposit',
      amountCents: 250000,
      paidOn: '2026-11-02',
      dueOn: null,
    })
    expect(
      parseExpense({ payee: 'Chef', description: '', amountCents: 90000, paidOn: null })
    ).toEqual({ payee: 'Chef', description: '', amountCents: 90000, paidOn: null, dueOn: null })
  })

  it('refuses no payee, no amount and a date that is not one', () => {
    const ok = { payee: 'Chef', description: '', amountCents: 100, paidOn: null, dueOn: null }
    expect(() => parseExpense({ ...ok, payee: ' ' })).toThrow(BadRequestException)
    expect(() => parseExpense({ ...ok, amountCents: 0 })).toThrow(BadRequestException)
    expect(() => parseExpense({ ...ok, dueOn: 'March' })).toThrow(BadRequestException)
  })
})

describe('add-ons (issue #14)', () => {
  const boat = { id: 'boat', name: ' Boat day ', priceCents: 8500, limit: 8, lastDay: '2027-06-01' }

  it('keeps each add-on’s name, price, limit and last day, and none from an older editor', () => {
    expect(parseTripInput(valid).addOns).toEqual([])
    expect(
      parseTripInput({ ...valid, addOns: [boat, { id: 'spa', name: 'Spa', priceCents: 12000 }] })
        .addOns
    ).toEqual([
      { id: 'boat', name: 'Boat day', priceCents: 8500, limit: 8, lastDay: '2027-06-01' },
      { id: 'spa', name: 'Spa', priceCents: 12000, limit: null, lastDay: null },
    ])
  })

  it('refuses an add-on without a name or price, a bad limit, or the same id twice', () => {
    for (const bad of [
      { ...boat, name: '' },
      { ...boat, priceCents: 0 },
      { ...boat, limit: 0 },
      { ...boat, lastDay: 'soon' },
      { ...boat, id: 'a b' },
    ])
      expect(() => parseTripInput({ ...valid, addOns: [bad] })).toThrow(BadRequestException)
    expect(() => parseTripInput({ ...valid, addOns: [boat, boat] })).toThrow(BadRequestException)
  })

  it('drops add-ons on a trip that collects no payments', () => {
    expect(parseTripInput({ ...valid, collectsPayments: false, addOns: [boat] }).addOns).toEqual([])
  })

  it('takes an add-on charge by id only, the price coming from the trip', () => {
    expect(parseAdjustment({ kind: 'charge', addOnId: 'boat', amountCents: 1 })).toMatchObject({
      kind: 'charge',
      addOnId: 'boat',
    })
    expect(() => parseAdjustment({ kind: 'credit', addOnId: 'boat' })).toThrow(BadRequestException)
    expect(parseAddOnPick({ guestId: 'g1', addOnId: 'boat' })).toEqual({
      guestId: 'g1',
      addOnId: 'boat',
    })
    expect(() => parseAddOnPick({ guestId: 'g1', addOnId: '' })).toThrow(BadRequestException)
  })

  it('takes the add-ons picked on the join form, each once', () => {
    const form = { name: 'Jordan Park', phone: '555-0100', email: 'jordan@example.com' }
    expect(parseJoin(form).addOnIds).toBeUndefined()
    expect(parseJoin({ ...form, addOnIds: ['boat', 'spa', 'boat'] }).addOnIds).toEqual([
      'boat',
      'spa',
    ])
    expect(() => parseJoin({ ...form, addOnIds: [5] })).toThrow(BadRequestException)
  })

  it('counts a new or repriced add-on as a change, but not one taken off', () => {
    const a = { id: 'boat', name: 'Boat day', priceCents: 8500, limit: 8, lastDay: null }
    const b = { id: 'spa', name: 'Spa', priceCents: 12000, limit: null, lastDay: null }
    expect(addOnsChanged([a, b], [b])).toBe(false)
    expect(addOnsChanged([a, b], [b, a])).toBe(false)
    expect(addOnsChanged([a], [{ ...a, priceCents: 9000 }])).toBe(true)
    expect(addOnsChanged([a], [a, b])).toBe(true)
    // As stored: Postgres hands back the keys in its own order.
    const stored = { id: 'boat', name: 'Boat day', limit: 8, lastDay: null, priceCents: 8500 }
    expect(addOnsChanged([stored, b], [a])).toBe(false)
  })
})
