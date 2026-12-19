import type { Guest, Trip } from '@prisma/client'
import {
  goingRole,
  optionsOf,
  publicAddOns,
  sampleJoinOff,
  shortName,
  toOrganizerTrip,
  toPublicTrip,
} from './trip-mapper'
import { giftCovers } from './trip-types'

const trip: Trip = {
  id: 't1',
  slug: 'mv-beach-house-2027-ab12',
  name: 'MV Beach House 2027',
  destination: "Martha's Vineyard, MA",
  startDate: '2027-06-18',
  endDate: '2027-06-21',
  timeZone: 'America/New_York',
  joinClosesAt: null,
  joinClosesZone: null,
  organizerName: 'Chris',
  description: 'A long weekend.',
  costPerPersonCents: 120000,
  installmentCount: 4,
  paymentDueDates: [],
  paymentReminderDays: null,
  firstPaymentCents: null,
  paymentShares: null,
  galleryTitle: 'The house',
  showGuestNames: true,
  paymentMethods: [{ kind: 'cashapp', label: '', handle: '$chrisMV' }],
  paymentInstructions: 'Zelle Chris, memo MV2027',
  published: true,
  isSample: false,
  maxGuests: null,
  joinMode: 'pay_first',
  refundPolicy: 'spot_filled',
  collectsPayments: true,
  photos: [{ url: '/seed/mv-1.svg', caption: 'Front' }],
  previewImage: null,
  highlights: [],
  keyDates: [],
  sections: [],
  addOns: [],
  itinerary: { acceptedOnly: false, days: [] },
  options: { roomChoice: true },
  createdAt: new Date(),
  receiptsAddress: null,
  deletedAt: null,
  saveTheDate: false,
  deletedByUserId: null,
  updatedAt: new Date(),
}

const guest = (id: string, status: string, firstName: string, lastName: string): Guest => ({
  id,
  tripId: 't1',
  firstName,
  lastName,
  email: `${id}@example.com`,
  phone: '555-0100',
  status,
  createdAt: new Date(),
  spotPaidAt: null,
  waitlistedAt: null,
  offeredAt: null,
  refundSentAt: null,
  droppedOutAt: null,
  dropOutRefundCents: null,
  userId: null,
  managedByUserId: null,
  emailProblem: null,
  emailProblemAt: null,
  roomId: null,
  roomNote: '',
  updatesStoppedAt: null,
  updatesToken: `token-${id}`,
  roomPriceSettledCents: null,
  wholeRoomId: null,
  organizerGoingAt: null,
})

const guests = [
  guest('g1', 'approved', 'Jordan', 'Price'),
  guest('g2', 'approved', 'Avery', 'Lane'),
  guest('g3', 'interested', 'Morgan', 'Reed'),
  guest('g4', 'declined', 'Riley', 'Stone'),
]

describe('toPublicTrip', () => {
  it('closes sign-ups once the trip has started, and says when it has ended (issue #88)', () => {
    expect(toPublicTrip({ ...trip, guests })).toMatchObject({ signupsClosed: false, ended: false })
    const past = { ...trip, startDate: '2020-01-10', endDate: '2020-01-12', guests }
    expect(toPublicTrip(past)).toMatchObject({ signupsClosed: true, ended: true })
  })

  it('never exposes payment instructions or guest contact details', () => {
    const json = JSON.stringify(toPublicTrip({ ...trip, guests }))
    expect(json).not.toContain('Zelle')
    expect(json).not.toContain('chrisMV')
    expect(json).not.toContain('@example.com')
    expect(json).not.toContain('555-0100')
  })

  it('names approved guests only, and counts the ones still joining, not the turned down', () => {
    const view = toPublicTrip({ ...trip, guests })
    expect(view.guestNames).toEqual(['Jordan P.', 'Avery L.'])
    expect(view.goingCount).toBe(2)
    expect(view.interestedCount).toBe(1)
    expect(JSON.stringify(view)).not.toContain('Morgan')
    expect(JSON.stringify(view)).not.toContain('Riley')
  })

  it('says whether the trip is a save the date, and never who is interested (issue #47)', () => {
    expect(toPublicTrip({ ...trip, guests }).saveTheDate).toBe(false)
    const view = toPublicTrip({ ...trip, saveTheDate: true, guests })
    expect(view.saveTheDate).toBe(true)
    expect(Object.keys(view).filter((k) => /interest/i.test(k))).toEqual(['interestedCount'])
  })

  it('never carries payment instructions, on any kind of trip', () => {
    for (const joinMode of ['accept_first', 'pay_first', 'first_come']) {
      const view = toPublicTrip({ ...trip, joinMode, guests })
      expect(view).not.toHaveProperty('paymentInstructions')
      expect(JSON.stringify(view)).not.toContain('Zelle')
    }
  })

  it('shows key dates without the organizer’s reminder settings', () => {
    const keyDates = [{ date: '2027-05-01', label: 'Final payment', remindDaysBefore: 7 }]
    expect(toPublicTrip({ ...trip, keyDates, guests }).keyDates).toEqual([
      { date: '2027-05-01', label: 'Final payment' },
    ])
  })

  it('never shows a key date only organizers see (issue #117)', () => {
    const keyDates = [
      { date: '2027-04-20', label: 'Send rooming list to the villa', organizersOnly: true },
      { date: '2027-05-01', label: 'Arrive' },
    ]
    const view = toPublicTrip({ ...trip, keyDates, guests })
    expect(view.keyDates).toEqual([{ date: '2027-05-01', label: 'Arrive' }])
    expect(JSON.stringify(view)).not.toContain('rooming list')
  })

  it('shows sections for everyone, never ones for accepted guests only (issue #85)', () => {
    const sections = [
      { title: 'What to pack', body: 'Beach stuff.', photos: [], acceptedOnly: false },
      { title: 'Getting there', body: 'Meet at gate 4.', photos: [], acceptedOnly: true },
    ]
    const view = toPublicTrip({ ...trip, sections, guests })
    expect(view.sections.map((s) => s.title)).toEqual(['What to pack'])
    expect(JSON.stringify(view)).not.toContain('gate 4')
  })

  it('reads a trip saved before sections as having none', () => {
    expect(toPublicTrip({ ...trip, sections: null as never, guests }).sections).toEqual([])
  })

  describe('itinerary (issue #174)', () => {
    const day = (title: string) => ({ title, plans: [{ time: '7 PM', text: title }], photos: [] })
    // The trip runs Fri Jun 18 to Mon Jun 21: four days.
    const days = [
      day('Arrive'),
      day('Beach'),
      day('Boat'),
      day('Home'),
      day('Day five'),
      day('Day six'),
    ]

    it('shows only the trip’s own days, never the days past its end', () => {
      const view = toPublicTrip({ ...trip, itinerary: { acceptedOnly: false, days }, guests })
      expect(view.itinerary?.days.map((d) => d.title)).toEqual(['Arrive', 'Beach', 'Boat', 'Home'])
      expect(JSON.stringify(view)).not.toContain('Day five')
    })

    it('never shows one for accepted guests only', () => {
      const view = toPublicTrip({ ...trip, itinerary: { acceptedOnly: true, days }, guests })
      expect(view.itinerary).toBeNull()
      expect(JSON.stringify(view)).not.toContain('Arrive')
    })

    it('shows none when it has no days, or only empty ones', () => {
      const empty = { title: '', plans: [], photos: [] }
      expect(toPublicTrip({ ...trip, guests }).itinerary).toBeNull()
      expect(
        toPublicTrip({ ...trip, itinerary: { acceptedOnly: false, days: [empty] }, guests })
          .itinerary
      ).toBeNull()
      expect(toPublicTrip({ ...trip, itinerary: null as never, guests }).itinerary).toBeNull()
    })

    it('hands days back with their keys in one order, however they were stored', () => {
      const stored = [{ photos: [], plans: [{ text: 'Dinner', time: '7 PM' }], title: 'Arrive' }]
      const org = toOrganizerTrip(
        {
          ...trip,
          itinerary: { days: stored, acceptedOnly: false },
          guests: [],
          members: [],
        } as never,
        0
      )
      expect(JSON.stringify(org.itinerary)).toBe(
        JSON.stringify({
          acceptedOnly: false,
          days: [{ title: 'Arrive', plans: [{ time: '7 PM', text: 'Dinner' }], photos: [] }],
        })
      )
    })

    it('keeps every day for the organizer', () => {
      const org = toOrganizerTrip(
        { ...trip, itinerary: { acceptedOnly: false, days }, guests: [], members: [] } as never,
        0
      )
      expect(org.itinerary.days).toHaveLength(6)
    })
  })

  it('never carries a guest’s stop-updates link', () => {
    expect(JSON.stringify(toPublicTrip({ ...trip, guests }))).not.toContain('token-')
  })

  it('shows the questions answered for everyone, never who asked', () => {
    // A whole question row, as if a query handed one over: only the question and answer come through.
    const row = {
      id: 'q1',
      question: 'Parking?',
      answer: 'Three cars.',
      askerName: 'Morgan Reed',
      askerEmail: 'morgan@example.com',
      askerUserId: 'user_9',
    }
    const view = toPublicTrip({ ...trip, guests, faq: [row] })
    expect(view.faq).toEqual([{ id: 'q1', question: 'Parking?', answer: 'Three cars.' }])
    expect(JSON.stringify(view)).not.toMatch(/Morgan|morgan@|user_9/)
  })

  it('counts an organizer going on their own trip as one of the crew, and says nothing more (issue #53)', () => {
    const org = { ...guest('g5', 'approved', 'Casey', 'Moss'), organizerGoingAt: new Date() }
    const view = toPublicTrip({ ...trip, guests: [...guests, org] })
    expect(view.goingCount).toBe(3)
    expect(view.guestNames).toContain('Casey M.')
    expect(JSON.stringify(view)).not.toContain('organizerGoingAt')
  })

  it('counts a spot a gift link holds as going, since it is paid for (issue #124)', () => {
    // Two accepted guests and one gift not yet claimed: the trip page says 3 going.
    const view = toPublicTrip({ ...trip, guests, spotsTaken: 3 })
    expect(view.goingCount).toBe(3)
  })

  it('carries no agreement or signature', () => {
    const json = JSON.stringify(toPublicTrip({ ...trip, guests }))
    expect(json).not.toMatch(/agreement|signed|typedName|textHash/i)
  })

  it('shows how many places are left in each room, never who took them', () => {
    const rooms = [
      {
        id: 'r1',
        tripId: 't1',
        position: 0,
        name: 'Primary suite',
        beds: 'King',
        capacity: 2,
        weight: 1.75,
        bedTypes: ['king'],
        minPeople: 2,
        priceCents: null,
        wholeRoomExtraCents: null,
      },
    ]
    const view = toPublicTrip({ ...trip, guests, rooms, roomTaken: new Map([['r1', 1]]) })
    expect(view.rooms).toEqual([
      {
        id: 'r1',
        name: 'Primary suite',
        beds: 'King',
        bedTypes: ['king'],
        capacity: 2,
        minPeople: 2,
        spotsLeft: 1,
        priceCents: 120000,
        paymentPlan: [300, 300, 300, 300].map((d) => ({ dueOn: null, amountCents: d * 100 })),
        wholeRoom: null,
      },
    ])
  })

  it('gives a room priced apart from the trip its own price and plan', () => {
    const rooms = [
      {
        id: 'r1',
        tripId: 't1',
        position: 0,
        name: 'Bunk room',
        beds: '',
        capacity: 4,
        weight: 1,
        bedTypes: [],
        minPeople: 1,
        priceCents: 80000,
        wholeRoomExtraCents: null,
      },
    ]
    const view = toPublicTrip({ ...trip, guests, rooms })
    expect(view.rooms[0]).toMatchObject({
      priceCents: 80000,
      paymentPlan: [200, 200, 200, 200].map((d) => ({ dueOn: null, amountCents: d * 100 })),
    })
  })

  it('offers a room to one guest only while it sleeps 2, has an extra price and is empty', () => {
    const room = (id: string, capacity: number, extra: number | null) => ({
      id,
      tripId: 't1',
      position: 0,
      name: id,
      beds: '',
      capacity,
      weight: 1,
      bedTypes: [],
      minPeople: 1,
      priceCents: 80000,
      wholeRoomExtraCents: extra,
    })
    const rooms = [
      room('two', 2, 40000),
      room('taken', 2, 40000),
      room('three', 3, 40000),
      room('none', 2, null),
    ]
    const view = toPublicTrip({ ...trip, guests, rooms, roomTaken: new Map([['taken', 1]]) })
    expect(view.rooms.map((r) => r.wholeRoom?.extraCents ?? null)).toEqual([
      40000,
      null,
      null,
      null,
    ])
    expect(view.rooms[0].wholeRoom!.paymentPlan).toEqual(
      [300, 300, 300, 300].map((d) => ({ dueOn: null, amountCents: d * 100 }))
    )
  })

  it('reads a trip saved before the cost split by how its rooms were priced', () => {
    expect(optionsOf({ options: { roomPricing: 'weights' } }).costSplit).toBe('room')
    expect(optionsOf({ options: { roomPricing: 'same' } }).costSplit).toBe('set')
    expect(optionsOf({ options: {} }).costSplit).toBe('even')
    expect(optionsOf({ options: { roomPricing: 'same' } })).not.toHaveProperty('roomPricing')
  })

  it('names the people open gifts hold a spot for after the accepted guests (owner’s decision, 2026-11-29)', () => {
    const view = toPublicTrip({ ...trip, guests, giftNames: ['Marcus Thompson', 'Dee'] })
    expect(view.guestNames).toEqual(['Jordan P.', 'Avery L.', 'Marcus T.', 'Dee'])
    const off = toPublicTrip({ ...trip, showGuestNames: false, guests, giftNames: ['Dee'] })
    expect(off.guestNames).toBeNull()
  })

  it('hides names when the organizer turns them off and guests choose no room', () => {
    const view = toPublicTrip({ ...trip, showGuestNames: false, options: {}, guests })
    expect(view.guestNames).toBeNull()
  })

  it('hides names when the organizer turns them off, even while guests choose rooms', () => {
    const view = toPublicTrip({ ...trip, showGuestNames: false, guests })
    expect(trip.options).toEqual({ roomChoice: true })
    expect(view.guestNames).toBeNull()
  })

  it('shows no rooms when room choice is off', () => {
    const rooms = [
      {
        id: 'r1',
        tripId: 't1',
        position: 0,
        name: 'Bunk room',
        beds: '',
        capacity: 4,
        weight: 1,
        bedTypes: [],
        minPeople: 1,
        priceCents: null,
        wholeRoomExtraCents: null,
      },
    ]
    const view = toPublicTrip({
      ...trip,
      options: { vendorCosts: true, confirmReceipts: true, waitlistBufferPercent: 0 },
      guests,
      rooms,
    })
    expect(view.rooms).toEqual([])
    expect(view.options).toEqual({ roomChoice: false, roomRequired: false, signupNote: '' })
  })
})

describe('add-ons on the public page (issue #14)', () => {
  const boat = { id: 'boat', name: 'Boat day', priceCents: 8500, limit: 8, lastDay: '2027-06-01' }
  const spa = { id: 'spa', name: 'Spa', priceCents: 12000, limit: null, lastDay: null }
  const withAddOns = { ...trip, addOns: [boat, spa], guests }

  it('lists each add-on with its price and places left, never who took one', () => {
    const view = toPublicTrip({ ...withAddOns, addOnTaken: new Map([['boat', 6]]) })
    expect(view.addOns).toEqual([
      {
        id: 'boat',
        name: 'Boat day',
        priceCents: 8500,
        lastDay: '2027-06-01',
        left: 2,
        closed: expect.any(Boolean),
      },
      {
        id: 'spa',
        name: 'Spa',
        priceCents: 12000,
        lastDay: null,
        left: null,
        closed: expect.any(Boolean),
      },
    ])
    expect(JSON.stringify(view.addOns)).not.toMatch(/Jordan|Avery|guest/i)
  })

  it('shows none when the trip lacks the paid feature (no counts asked) or collects no payments', () => {
    expect(toPublicTrip(withAddOns).addOns).toEqual([])
    expect(publicAddOns({ ...withAddOns, collectsPayments: false }, new Map())).toEqual([])
  })

  it('says Full at the limit, and closed after the last day, or after the trip without one', () => {
    const [b, s] = publicAddOns(
      withAddOns,
      new Map([['boat', 9]]),
      new Date('2027-06-02T12:00:00Z')
    )
    expect(b).toMatchObject({ left: 0, closed: true })
    expect(s).toMatchObject({ left: null, closed: false })
    const [, after] = publicAddOns(withAddOns, new Map(), new Date('2027-06-22T12:00:00Z'))
    expect(after.closed).toBe(true)
    const [onTheDay] = publicAddOns(withAddOns, new Map(), new Date('2027-06-01T20:00:00Z'))
    expect(onTheDay.closed).toBe(false)
  })
})

describe('shortName', () => {
  it('keeps the first name and the last initial', () => {
    expect(shortName('Jordan', 'price')).toBe('Jordan P.')
    expect(shortName('Cher', '')).toBe('Cher')
  })
})

describe('sampleJoinOff', () => {
  const was = process.env.RAILWAY_ENVIRONMENT_NAME
  afterEach(() => {
    if (was === undefined) delete process.env.RAILWAY_ENVIRONMENT_NAME
    else process.env.RAILWAY_ENVIRONMENT_NAME = was
  })

  it('closes joining a sample trip on the live site only', () => {
    process.env.RAILWAY_ENVIRONMENT_NAME = 'production'
    expect(sampleJoinOff(true)).toBe(true)
    expect(sampleJoinOff(false)).toBe(false)
    expect(toPublicTrip({ ...trip, isSample: true, guests: [] }).sampleJoinOff).toBe(true)
    process.env.RAILWAY_ENVIRONMENT_NAME = 'dev'
    expect(sampleJoinOff(true)).toBe(false)
    delete process.env.RAILWAY_ENVIRONMENT_NAME
    expect(sampleJoinOff(true)).toBe(false)
  })
})

// Removed from the People screen after "I'm going too" (owner's decisions, 2026-12-10): a guest now, who signs next.
describe('an organizer going who is removed from the trip', () => {
  const going = {
    ...guest('g1', 'approved', 'Tiane', 'Hill'),
    userId: 'u-tiane',
    organizerGoingAt: new Date(),
    agreement: null,
    payments: [],
    adjustments: [],
  }
  const row = (members: { userId: string }[]) => ({
    ...trip,
    options: { costSplit: 'even', ownPartCents: 50000 },
    guests: [going],
    members,
  })

  it('is an organizer while still on the People screen, with their own part counted', () => {
    const [g] = toOrganizerTrip(row([{ userId: 'u-tiane' }]), 10).guests
    expect(g).toMatchObject({ organizer: true, mustSign: false })
    expect(g.terms?.paidCents).toBe(50000)
  })

  it('is a guest who must sign once removed, owing only the charges on their balance', () => {
    const [g] = toOrganizerTrip(row([{ userId: 'u-owner' }]), 10).guests
    expect(g).toMatchObject({ organizer: false, mustSign: true })
    expect(g.terms).toMatchObject({ priceCents: 0, paidCents: 0 })
  })

  it('signs nothing more once their agreement is on file, and gives up a spot they no longer hold', () => {
    const run = () => false
    expect(goingRole({ ...going, agreement: { id: 's1' } }, run).mustSign).toBe(false)
    expect(goingRole({ ...going, status: 'declined' }, run).mustSign).toBe(false)
    expect(goingRole({ ...going, organizerGoingAt: null }, run)).toEqual({
      organizer: false,
      mustSign: false,
    })
  })
})

describe('a gifted spot with an add-on on it (issue #14)', () => {
  const terms = {
    priceCents: 120000,
    installmentCount: 4,
    startDate: '2027-06-18',
    endDate: '2027-06-21',
    refundTerms: '',
    firstInstallmentCents: 0,
    paidCents: 0,
    pendingCents: 0,
    adjustmentCents: 8500,
    giftCents: 120000,
    addOnCents: 8500,
    balanceCents: 8500,
    schedule: [],
  }

  it('asks the guest for nothing when only add-ons are left, but does for any other charge', () => {
    expect(giftCovers(terms)).toBe(true)
    expect(giftCovers({ ...terms, addOnCents: 0 })).toBe(false)
    expect(giftCovers({ ...terms, giftCents: 0, priceCents: 0, adjustmentCents: 0 })).toBe(false)
  })
})
