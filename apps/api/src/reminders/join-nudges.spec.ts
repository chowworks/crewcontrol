import type { ClerkService } from '../auth/clerk.service'
import type { EmailsService } from '../messaging/emails.service'
import type { PrismaService } from '../prisma/prisma.service'
import { DEFAULT_TRIP_OPTIONS } from '../trips/trip-types'
import type { TripsService } from '../trips/trips.service'
import { RemindersService } from './reminders.service'

// Join nudges (issue #176): who gets one, and who never does. The row is used as the trip as it is.
jest.mock('../trips/trip-mapper', () => ({ toOrganizerTrip: (row: unknown) => row }))

type Start = {
  id: string
  tripId: string
  userId: string
  startedAt: Date
  fromGift: boolean
  nudges: number
  updatesToken: string
  updatesStoppedAt: Date | null
}

const started = new Date('2027-01-04T18:00:00Z')
const day = (n: number) => new Date(Date.UTC(2027, 0, 4 + n, 14, 30))

function setup(
  trip: Partial<{
    joinNudges: boolean
    maxGuests: number | null
    startDate: string
    guests: { userId: string | null; managedByUserId: string | null; status: string }[]
    gifts: { gift: boolean; email: string | null; claimedAt: Date | null }[]
    members: string[]
  }> = {}
) {
  const starts: Start[] = ['dana', 'kendra', 'marcus', 'nia'].map((userId, i) => ({
    id: `s${i}`,
    tripId: 't1',
    userId,
    startedAt: started,
    fromGift: false,
    nudges: 0,
    updatesToken: `tok-${userId}`,
    updatesStoppedAt: null,
  }))
  const row = {
    id: 't1',
    slug: 'aruba-2028',
    name: 'Aruba Crew Getaway 2028',
    organizerName: 'Nia',
    startDate: trip.startDate ?? '2027-03-03',
    endDate: '2027-03-08',
    timeZone: 'America/New_York',
    maxGuests: trip.maxGuests ?? null,
    options: { ...DEFAULT_TRIP_OPTIONS, joinNudges: trip.joinNudges ?? true },
    guests: trip.guests ?? [],
    gifts: trip.gifts ?? [],
    members: (trip.members ?? []).map((userId) => ({ userId })),
  }
  const prisma = {
    trip: { findMany: async () => [], findUniqueOrThrow: async () => row },
    expense: { findMany: async () => [] },
    joinStart: {
      findMany: async () =>
        starts.filter((s) => s.nudges < 2 && !s.fromGift && !s.updatesStoppedAt),
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; nudges: number }
        data: { nudges: number }
      }) => {
        const s = starts.find((x) => x.id === where.id && x.nudges === where.nudges)
        if (s) s.nudges = data.nudges
        return { count: s ? 1 : 0 }
      },
    },
  }
  const clerk = {
    people: async (ids: string[]) =>
      new Map(ids.map((id) => [id, { name: `${id} Example`, email: `${id}@example.com` }])),
    verifiedEmails: async (id: string) => [`${id}@example.com`],
  }
  const sendJoinNudge = jest.fn(async () => true)
  const service = new RemindersService(
    prisma as unknown as PrismaService,
    { organizerContact: async () => ({ email: 'nia@example.com' }) } as unknown as TripsService,
    { sendJoinNudge } as unknown as EmailsService,
    clerk as unknown as ClerkService
  )
  const to = () => sendJoinNudge.mock.calls.map((c) => (c as unknown[])[2])
  return { service, starts, sendJoinNudge, to }
}

describe('join nudges', () => {
  it('sends one 2 days after someone started and one a week after, then stops', async () => {
    const { service, sendJoinNudge, to } = setup()
    expect(await service.run(day(1))).toBe(0)
    expect(await service.run(day(2))).toBe(4)
    expect(await service.run(day(3))).toBe(0)
    expect(await service.run(day(7))).toBe(4)
    expect(await service.run(day(8))).toBe(0)
    expect(to()).toHaveLength(8)
    const [join, stopLink] = sendJoinNudge.mock.calls[0] as unknown as [
      { firstName: string; link: string },
      string,
    ]
    expect(join.firstName).toBe('dana')
    expect(join.link).toMatch(/\/t\/aruba-2028\/join$/)
    expect(stopLink).toMatch(/\/stop\/tok-dana$/)
  })

  it('sends nothing while the trip has them off, is full or has started', async () => {
    expect(await setup({ joinNudges: false }).service.run(day(2))).toBe(0)
    const full = setup({
      maxGuests: 1,
      guests: [{ userId: 'jordan', managedByUserId: null, status: 'approved' }],
    })
    expect(await full.service.run(day(2))).toBe(0)
    expect(await setup({ startDate: '2027-01-06' }).service.run(day(2))).toBe(0)
  })

  it('skips anyone who joined, runs the trip or has a gift waiting for their email', async () => {
    const { service, to } = setup({
      guests: [
        { userId: 'dana', managedByUserId: null, status: 'interested' },
        { userId: null, managedByUserId: 'kendra', status: 'interested' },
      ],
      members: ['nia'],
      gifts: [{ gift: true, email: 'marcus@example.com', claimedAt: null }],
    })
    expect(await service.run(day(2))).toBe(0)
    expect(to()).toEqual([])
  })
})
