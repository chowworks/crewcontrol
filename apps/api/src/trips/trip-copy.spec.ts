import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common'
import type { Trip } from '@prisma/client'
import type { ClerkService } from '../auth/clerk.service'
import type { EmailsService } from '../messaging/emails.service'
import type { PrismaService } from '../prisma/prisma.service'
import { copiedPlanLayout, copiedTrip, daysBetween, parseTripCopy, shiftDate } from './trip-copy'
import { TripsService } from './trips.service'
import type { RoomPlanLayout } from './trip-types'

// Copy a trip as a new draft (issue #177): the setup comes along, the people and the money don't, and every date moves
// by the gap between the old start and the new one.
const tulum = {
  id: 't1',
  slug: 'tulum-40th-2027',
  name: 'Tulum 40th',
  destination: 'Tulum, Mexico',
  startDate: '2027-03-12',
  endDate: '2027-03-16',
  timeZone: 'America/Cancun',
  joinClosesAt: '2027-02-26T17:00',
  organizerName: 'Kendra',
  description: 'Villa week',
  costPerPersonCents: 120000,
  installmentCount: 2,
  paymentDueDates: ['2027-01-05', '2027-02-05'],
  paymentReminderDays: 3,
  firstPaymentCents: 30000,
  paymentShares: null,
  galleryTitle: 'The villa',
  showGuestNames: true,
  paymentMethods: [{ kind: 'zelle', handle: 'kendra@example.com' }],
  paymentInstructions: '',
  published: true,
  isSample: false,
  maxGuests: 12,
  joinMode: 'pay_first',
  refundPolicy: 'first_payment_kept',
  collectsPayments: true,
  photos: [{ url: 'r2:trip-photos/a.jpg', caption: '' }],
  previewImage: 'r2:trip-photos/preview-x.jpg',
  highlights: [{ icon: 'sun', title: 'Pool', line: 'Private' }],
  keyDates: [
    { date: '2027-01-05', label: 'Deposit', remindDaysBefore: 3 },
    { date: '2027-02-20', label: 'Book chef', organizersOnly: true, doneOn: '2027-02-18' },
  ],
  sections: [],
  itinerary: { acceptedOnly: true, days: [{ title: 'Arrive', plans: [], photos: [] }] },
  options: { roomChoice: true, lateNudges: true },
  receiptsAddress: 'tulum-40th',
  deletedAt: null,
  deletedByUserId: null,
  saveTheDate: false,
  createdAt: new Date(),
  updatedAt: new Date(),
} as unknown as Trip

describe('copying a trip', () => {
  it('moves every date by the gap to the new start, across a month end and a leap day', () => {
    expect(daysBetween('2027-03-12', '2028-03-11')).toBe(365)
    expect(shiftDate('2027-01-31', 30)).toBe('2027-03-02')
    const copy = copiedTrip(tulum, { name: 'Tulum 41st', startDate: '2028-03-11' })
    expect(copy.startDate).toBe('2028-03-11')
    expect(copy.endDate).toBe('2028-03-15')
    expect(copy.paymentDueDates).toEqual(['2028-01-05', '2028-02-05'])
    expect(copy.keyDates).toEqual([
      { date: '2028-01-05', label: 'Deposit', remindDaysBefore: 3 },
      { date: '2028-02-20', label: 'Book chef', organizersOnly: true },
    ])
    // Joining closes as long before the start, at the same time of day (issue #182).
    expect(copy.joinClosesAt).toBe('2028-02-26T17:00')
  })

  it('keeps the setup and makes an unpublished draft with the new name', () => {
    const copy = copiedTrip(tulum, { name: 'Tulum 41st', startDate: '2027-03-12' })
    expect(copy).toMatchObject({
      name: 'Tulum 41st',
      published: false,
      photos: tulum.photos,
      highlights: tulum.highlights,
      itinerary: tulum.itinerary,
      costPerPersonCents: 120000,
      firstPaymentCents: 30000,
      paymentMethods: tulum.paymentMethods,
      joinMode: 'pay_first',
      refundPolicy: 'first_payment_kept',
      maxGuests: 12,
      timeZone: 'America/Cancun',
    })
    expect(copy.options.roomChoice).toBe(true)
    // Never the old trip's own address for receipts, link or preview picture.
    expect(copy).not.toHaveProperty('receiptsAddress')
    expect(copy).not.toHaveProperty('slug')
    expect(copy).not.toHaveProperty('previewImage')
  })

  it('keeps the floor plan’s rooms, pointed at the copy’s rooms, with nobody in them', () => {
    const layout = {
      sections: [{ id: 's1', name: 'Upstairs', beside: false, cols: 10, rows: 8 }],
      tiles: [
        { id: 'a', sectionId: 's1', roomId: 'r1', landmark: null, x: 0, y: 0, w: 4, h: 4 },
        {
          id: 'b',
          sectionId: 's1',
          roomId: null,
          landmark: { kind: 'pool', label: 'Pool' },
          x: 5,
          y: 0,
          w: 2,
          h: 2,
        },
      ],
      spots: [{ roomId: 'r1', index: 0, name: 'Dana K.', guestId: 'g1', interestId: null }],
      waiting: ['Marcus'],
    } as RoomPlanLayout
    const copy = copiedPlanLayout(layout, new Map([['r1', 'n1']]))
    expect(copy.tiles.map((t) => t.roomId)).toEqual(['n1', null])
    expect(copy.spots).toEqual([])
    expect(copy.waiting).toEqual([])
  })

  it('needs a name and a real start date', () => {
    expect(() => parseTripCopy({ name: '', startDate: '2028-03-11' })).toThrow(BadRequestException)
    expect(() => parseTripCopy({ name: 'Tulum', startDate: 'next year' })).toThrow(
      BadRequestException
    )
    expect(parseTripCopy({ name: ' Tulum 41st ', startDate: '2028-03-11' })).toEqual({
      name: 'Tulum 41st',
      startDate: '2028-03-11',
    })
  })

  const setup = (approved: number, found: Trip | null) => {
    const prisma = {
      $transaction: jest.fn(),
      trip: { findFirst: jest.fn().mockResolvedValue(found) },
      earlyAccessRequest: { count: jest.fn().mockResolvedValue(approved) },
      systemSettings: { findUnique: jest.fn().mockResolvedValue({ limitedPreview: true }) },
    }
    const clerk = { verifiedEmails: jest.fn().mockResolvedValue(['dana@example.com']) }
    const service = new TripsService(
      prisma as unknown as PrismaService,
      clerk as unknown as ClerkService,
      {} as EmailsService
    )
    return { prisma, service }
  }
  const input = { name: 'Tulum 41st', startDate: '2028-03-11' }

  it('refuses someone who may not start trips before reading the trip', async () => {
    const { prisma, service } = setup(0, tulum)
    await expect(service.copy('t1', input, { userId: 'u1', isAdmin: false })).rejects.toThrow(
      ForbiddenException
    )
    expect(prisma.trip.findFirst).not.toHaveBeenCalled()
  })

  it('reads only a trip the caller owns, and copies nothing else', async () => {
    const { prisma, service } = setup(1, null)
    await expect(service.copy('t1', input, { userId: 'u1', isAdmin: false })).rejects.toThrow(
      NotFoundException
    )
    expect(prisma.trip.findFirst.mock.calls[0][0].where).toEqual({
      id: 't1',
      deletedAt: null,
      members: { some: { userId: 'u1', role: 'owner' } },
    })
    expect(prisma.$transaction).not.toHaveBeenCalled()
  })
})
