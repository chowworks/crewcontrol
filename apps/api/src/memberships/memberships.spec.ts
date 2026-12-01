import { BadRequestException } from '@nestjs/common'
import { parseOrganizerRequest } from '../trips/trip-input'
import { parseMemberEmail, parseMembership } from './membership-input'
import type { ClerkService } from '../auth/clerk.service'
import type { PrismaService } from '../prisma/prisma.service'
import { PAID_FEATURES, type PaidFeature } from '../trips/trip-types'
import {
  activeFeatures,
  allChosen,
  grantedFeatures,
  hasEnded,
  MembershipsService,
  today,
} from './memberships.service'

const at = (iso: string) => new Date(iso)

describe('paid features', () => {
  it('stay on through their last day in Eastern time, then switch off', () => {
    // 11:30 PM Eastern on Nov 15 is already Nov 16 in UTC.
    const lateEvening = at('2026-11-16T04:30:00Z')
    expect(today(lateEvening)).toBe('2026-11-15')
    expect(hasEnded('2026-11-15', lateEvening)).toBe(false)
    expect(hasEnded('2026-11-14', lateEvening)).toBe(true)
    expect(hasEnded(null, lateEvening)).toBe(false)
  })

  it('add up across a person’s memberships, leaving out ended ones', () => {
    const now = at('2026-11-15T15:00:00Z')
    const on = activeFeatures(
      [
        {
          features: ['custom_domain'],
          allFeatures: false,
          allOf: [],
          endsOn: at('2026-11-01T00:00:00Z'),
        },
        { features: ['organizer_link'], allFeatures: false, allOf: [], endsOn: null },
      ],
      now
    )
    expect([...on]).toEqual(['organizer_link'])
  })

  it('keep every box ticked as "all", and all of a group as that group', () => {
    const keys = PAID_FEATURES.map((f) => f.key)
    expect(allChosen(keys)).toEqual({
      allFeatures: true,
      allOf: [...new Set(PAID_FEATURES.map((f) => f.bucket))],
    })
    const planning = PAID_FEATURES.filter((f) => f.bucket === 'Planning').map((f) => f.key)
    expect(allChosen(planning)).toEqual({ allFeatures: false, allOf: ['Planning'] })
    // Unticking one after all: back to a plain list, no group whole.
    expect(allChosen(['organizer_link', 'room_planner'])).toEqual({
      allFeatures: false,
      allOf: [],
    })
  })

  it('include a feature added later for "all" and for its whole group, not for a plain list', () => {
    const later = {
      key: 'later_feature' as PaidFeature,
      title: 'Later',
      text: '',
      bucket: 'Planning',
      built: true,
    }
    PAID_FEATURES.push(later)
    try {
      const grant = (g: { features: string[]; allFeatures?: boolean; allOf?: string[] }) =>
        grantedFeatures({ allFeatures: false, allOf: [], ...g }).has(later.key)
      expect(grant({ features: ['room_planner'], allFeatures: true })).toBe(true)
      expect(grant({ features: ['room_planner'], allOf: ['Planning'] })).toBe(true)
      expect(grant({ features: ['organizer_link'], allOf: ['Branding'] })).toBe(false)
      expect(grant({ features: ['room_planner', 'guest_requests'] })).toBe(false)
    } finally {
      PAID_FEATURES.pop()
    }
  })

  it('take Undo’s saved "all" settings as they were, refusing unknown groups', () => {
    const keys = PAID_FEATURES.map((f) => f.key)
    // A member saved before "all" existed, with every box ticked: Undo keeps them a plain list.
    expect(
      parseMembership({ features: keys, keep: { allFeatures: false, allOf: [] } }).keep
    ).toEqual({ allFeatures: false, allOf: [] })
    expect(parseMembership({ features: keys }).keep).toBeUndefined()
    for (const keep of [
      { allFeatures: 'yes', allOf: [] },
      { allFeatures: false, allOf: ['Nope'] },
    ])
      expect(() => parseMembership({ features: keys, keep })).toThrow(BadRequestException)
  })

  it('take the admin’s ticks, an optional last day and a note', () => {
    expect(
      parseMembership({
        features: ['custom_domain', 'custom_domain'],
        endsOn: '2027-11-15',
        note: '  Paid $40 by Zelle  ',
      })
    ).toEqual({ features: ['custom_domain'], endsOn: '2027-11-15', note: 'Paid $40 by Zelle' })
    expect(parseMembership({ features: ['organizer_link'] })).toEqual({
      features: ['organizer_link'],
      endsOn: null,
      note: '',
    })
    for (const bad of [
      { features: [] },
      { features: ['free_lunch'] },
      { features: ['custom_domain'], endsOn: '2027-02-30' },
      { features: ['custom_domain'], note: 'x'.repeat(2001) },
    ])
      expect(() => parseMembership(bad)).toThrow(BadRequestException)
  })

  it('keep emails lowercased', () => {
    expect(parseMemberEmail(' Dana@Example.com ')).toBe('dana@example.com')
    expect(() => parseMemberEmail('dana')).toThrow(BadRequestException)
  })

  it('can be asked for by name, with or without a reason', () => {
    expect(parseOrganizerRequest({ kind: 'feature_access', feature: 'custom_domain' })).toEqual({
      kind: 'feature_access',
      feature: 'custom_domain',
      text: '',
    })
    expect(() => parseOrganizerRequest({ kind: 'feature_access', feature: 'x' })).toThrow(
      BadRequestException
    )
  })
})

describe('Add a member search', () => {
  const users = [
    // Tasha's membership is under her second email.
    {
      id: 'u1',
      name: 'Tasha Mayfield',
      email: 'tasha@example.org',
      emails: ['tasha@example.org', 'tasha.m@example.com'],
    },
    { id: 'u2', name: 'Maya Kelley', email: 'maya@example.com', emails: ['maya@example.com'] },
    {
      id: 'u3',
      name: 'Marcus Reed',
      email: 'marcus.reed@example.com',
      emails: ['marcus.reed@example.com'],
    },
    { id: 'u4', name: 'Mara Lin', email: 'mara@example.com', emails: ['mara@example.com'] },
  ]
  const prisma = {
    membership: { findMany: async () => [{ email: 'tasha.m@example.com' }] },
    organizerRequest: { findMany: async () => [{ userId: 'u2', feature: 'custom_domain' }] },
    tripMember: { findMany: async () => [{ userId: 'u3' }, { userId: 'u3' }, { userId: 'u1' }] },
  } as unknown as PrismaService
  const clerk = { search: async () => users } as unknown as ClerkService
  const service = new MembershipsService(prisma, clerk)

  it('gives each person a hint: member first, then what they asked for, then their trips', async () => {
    expect((await service.findPeople('ma')).people).toEqual([
      {
        name: 'Tasha Mayfield',
        email: 'tasha.m@example.com',
        hint: 'Already a member',
        isMember: true,
      },
      {
        name: 'Maya Kelley',
        email: 'maya@example.com',
        hint: 'Asked for Custom domains',
        isMember: false,
      },
      {
        name: 'Marcus Reed',
        email: 'marcus.reed@example.com',
        hint: 'Runs 2 trips',
        isMember: false,
      },
      { name: 'Mara Lin', email: 'mara@example.com', hint: 'Signed in', isMember: false },
    ])
  })

  it('waits for two letters before searching', async () => {
    expect(await service.findPeople(' m ')).toEqual({ people: [], failed: false })
  })

  it('says so when the sign-in service could not be searched', async () => {
    const down = new MembershipsService(prisma, {
      search: async () => null,
    } as unknown as ClerkService)
    expect(await down.findPeople('ma')).toEqual({ people: [], failed: true })
  })
})
