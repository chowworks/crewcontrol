import type { PrismaService } from '../prisma/prisma.service'
import type { MyActions } from '../trips/trip-types'
import { BadgeService, badgeMessage, parsePushSignup } from './badge.service'
import type { JoinService } from './join.service'
import type { MembershipsService } from '../memberships/memberships.service'

type Phone = {
  id: string
  userId: string
  endpoint: string
  p256dh: string
  auth: string
  badge: number
}

function setup(phones: Phone[], counts: Record<string, MyActions>) {
  const prisma = {
    pushSubscription: {
      findMany: async () => phones.map((p) => ({ ...p })),
      update: async ({ where, data }: { where: { id: string }; data: { badge: number } }) => {
        phones.find((p) => p.id === where.id)!.badge = data.badge
      },
      deleteMany: async ({ where }: { where: { id: string } }) => {
        phones.splice(
          phones.findIndex((p) => p.id === where.id),
          1
        )
        return { count: 1 }
      },
    },
  }
  const join = { myActions: async ({ userId }: { userId: string }) => counts[userId] }
  const service = new BadgeService(
    prisma as unknown as PrismaService,
    join as unknown as JoinService,
    { has: async (userId: string) => userId !== 'unpaid' } as unknown as MembershipsService
  )
  return { service, phones }
}

const actions = (...items: MyActions['items']): MyActions => ({
  total: items.reduce((n, i) => n + i.count, 0),
  items,
})
const aruba = {
  href: '/organize/t1/control',
  name: 'Aruba 2028',
  count: 2,
  as: 'organizer' as const,
}
const tulum = { href: '/t/tulum/join', name: 'Tulum 40th', count: 1, as: 'guest' as const }
const phone = (id: string, userId: string, badge: number): Phone => ({
  id,
  userId,
  endpoint: `https://push.example.com/${id}`,
  p256dh: 'k',
  auth: 'a',
  badge,
})

describe('the Home Screen badge', () => {
  it('pushes only phones whose count went up, with the new count', async () => {
    const { service, phones } = setup([phone('p1', 'u1', 1), phone('p2', 'u2', 3)], {
      u1: actions(aruba, tulum),
      u2: actions(aruba),
    })
    const send = jest.fn(async () => ({}))
    expect(await service.run(send as never)).toBe(1)
    expect(send).toHaveBeenCalledTimes(1)
    const [to, payload] = send.mock.calls[0] as unknown as [{ endpoint: string }, string]
    expect(to.endpoint).toBe('https://push.example.com/p1')
    expect(JSON.parse(payload)).toEqual({
      badge: 3,
      title: '3 things need you',
      body: 'Aruba 2028: 2 · A payment is due for Tulum 40th',
      url: '/organize',
    })
    // A lower count is remembered without a push, so the next rise pushes again.
    expect(phones.map((p) => p.badge)).toEqual([3, 2])
    expect(await service.run(send as never)).toBe(0)
  })

  it('counts only payments they owe without the paid feature', async () => {
    const { service, phones } = setup([phone('p1', 'unpaid', 0)], { unpaid: actions(aruba) })
    const send = jest.fn(async () => ({}))
    // Aruba's 2 actions are on a trip they run: not counted, no push.
    expect(await service.run(send as never)).toBe(0)
    expect(phones[0].badge).toBe(0)
    const owes = setup([phone('p2', 'unpaid', 0)], { unpaid: actions(aruba, tulum) })
    expect(await owes.service.run(send as never)).toBe(1)
    const [, payload] = send.mock.calls[0] as unknown as [unknown, string]
    expect(JSON.parse(payload)).toMatchObject({
      badge: 1,
      body: 'A payment is due for Tulum 40th',
      url: '/t/tulum/join',
    })
  })

  it('forgets a phone that turned notifications off', async () => {
    const { service, phones } = setup([phone('p1', 'u1', 0)], { u1: actions(aruba) })
    const send = jest.fn(async () => {
      throw Object.assign(new Error('gone'), { statusCode: 410 })
    })
    expect(await service.run(send as never)).toBe(0)
    expect(phones).toEqual([])
  })

  it('opens the one place that needs them, or Your trips', () => {
    expect(badgeMessage(actions(tulum))).toEqual({
      title: '1 thing needs you',
      body: 'A payment is due for Tulum 40th',
      url: '/t/tulum/join',
    })
  })

  it('takes only a phone’s https push sign-up', () => {
    const ok = { endpoint: 'https://web.push.apple.com/x', keys: { p256dh: 'k', auth: 'a' } }
    expect(parsePushSignup(ok)).toEqual({ endpoint: ok.endpoint, p256dh: 'k', auth: 'a' })
    expect(() => parsePushSignup({ ...ok, endpoint: 'http://x' })).toThrow()
    expect(() => parsePushSignup({ endpoint: ok.endpoint })).toThrow()
  })
})
