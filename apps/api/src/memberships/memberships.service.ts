import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import type { Membership as MembershipRow } from '@prisma/client'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsSystem } from '../core/tenant-context'
import { PrismaService } from '../prisma/prisma.service'
import {
  PAID_FEATURES,
  type MemberSearch,
  type Membership,
  type MembershipInput,
  type MyFeatures,
  type PaidFeature,
} from '../trips/trip-types'

/** Today in Eastern time (YYYY-MM-DD): a membership's features stay on through its last day there. */
export function today(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)

/** Whether a membership's last day has passed. */
export const hasEnded = (endsOn: string | null, now = new Date()) =>
  endsOn !== null && endsOn < today(now)

type Grant = Pick<MembershipRow, 'features' | 'allFeatures' | 'allOf'>

/**
 * The features one membership gives, ended or not: the ticked ones, plus every feature when every box was ticked and
 * every feature in a group when all of that group was, so a feature added later is included.
 */
export function grantedFeatures(r: Grant): Set<PaidFeature> {
  return new Set(
    PAID_FEATURES.filter(
      (f) => r.allFeatures || r.allOf.includes(f.bucket) || r.features.includes(f.key)
    ).map((f) => f.key)
  )
}

/** Choosing every box (or every box in a group) is kept as "all", not as today's list. */
export function allChosen(features: PaidFeature[]): Pick<MembershipRow, 'allFeatures' | 'allOf'> {
  const ticked = (b: string | null) =>
    PAID_FEATURES.filter((f) => b === null || f.bucket === b).every((f) => features.includes(f.key))
  return {
    allFeatures: ticked(null),
    allOf: [...new Set(PAID_FEATURES.map((f) => f.bucket))].filter(ticked),
  }
}

/** The features a person's memberships give them today (one per verified email, usually one in all). */
export function activeFeatures(rows: (Grant & Pick<MembershipRow, 'endsOn'>)[], now = new Date()) {
  const on = new Set<PaidFeature>()
  for (const r of rows)
    if (!hasEnded(day(r.endsOn), now)) for (const f of grantedFeatures(r)) on.add(f)
  return on
}

/**
 * Paid features (issue #90). The admin gives a person features by email; nothing is paid through Travel HQ. A person
 * has a feature when a membership for one of their verified emails ticks it and its last day hasn't passed. When it
 * ends, the feature quietly switches off: whatever uses it falls back to the free way, never to a dead page.
 */
@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clerk: ClerkService
  ) {}

  /** A person's memberships, by their verified emails. Trusted work: only the admin reads the table. */
  private async mine(userId: string): Promise<MembershipRow[]> {
    const emails = await this.clerk.verifiedEmails(userId)
    if (!emails.length) return []
    return runAsSystem(() => this.prisma.membership.findMany({ where: { email: { in: emails } } }))
  }

  /** The one check: does this person have this paid feature today? Every paid feature asks it, on the API. */
  async has(userId: string, feature: PaidFeature): Promise<boolean> {
    return activeFeatures(await this.mine(userId)).has(feature)
  }

  /**
   * Does this trip have this paid feature today? A trip gets a feature when one of its owners has it. Trusted work: a
   * guest asking can't read the trip's owners.
   */
  async tripHas(tripId: string, feature: PaidFeature): Promise<boolean> {
    const owners = await runAsSystem(() =>
      this.prisma.tripMember.findMany({
        where: { tripId, role: 'owner' },
        select: { userId: true },
      })
    )
    for (const o of owners) if (await this.has(o.userId, feature)) return true
    return false
  }

  /** Every paid feature this person has today. */
  async featuresOf(userId: string): Promise<Set<PaidFeature>> {
    return activeFeatures(await this.mine(userId))
  }

  /** What the signed-in person has, and the features to introduce in a popup (each once). */
  async myFeatures(caller: Caller): Promise<MyFeatures> {
    const rows = await this.mine(caller.userId)
    const on = activeFeatures(rows)
    const seen = new Set(rows.flatMap((r) => r.introsSeen))
    const endsOn = (f: PaidFeature) => {
      const ends = rows
        .filter((r) => grantedFeatures(r).has(f) && !hasEnded(day(r.endsOn)))
        .map((r) => day(r.endsOn))
      // No end on any of them wins; otherwise the latest last day.
      return ends.includes(null) ? null : (ends.sort().at(-1) ?? null)
    }
    return {
      features: PAID_FEATURES.map((f) => ({
        key: f.key,
        has: on.has(f.key),
        endsOn: on.has(f.key) ? endsOn(f.key) : null,
      })),
      intros: PAID_FEATURES.filter((f) => on.has(f.key) && !seen.has(f.key)).map((f) => f.key),
      // Read as the caller: their own seats on the trips they work on.
      runsTrips: (await this.prisma.tripMember.count({ where: { userId: caller.userId } })) > 0,
    }
  }

  /** The person closed the popup for these features: don't show them again. Only features they hold are kept. */
  async markSeen(caller: Caller, features: PaidFeature[]): Promise<void> {
    const rows = await this.mine(caller.userId)
    await runAsSystem(() =>
      Promise.all(
        rows.map((r) => {
          const granted = grantedFeatures(r)
          const held = features.filter((f) => granted.has(f) && !r.introsSeen.includes(f))
          // Appended in the database, so an admin's change in between isn't written over.
          return held.length
            ? this.prisma.membership.update({
                where: { id: r.id },
                data: { introsSeen: { push: held } },
              })
            : null
        })
      )
    )
  }

  /**
   * Add a member's search: everyone who has signed in whose name or email matches, each with a hint (already a
   * member, the paid feature they asked for, how many trips they run). Admin only. Trusted work, because the hints
   * read other people's requests and trips.
   */
  async findPeople(query: string): Promise<MemberSearch> {
    const q = query.trim().slice(0, 100)
    if (q.length < 2) return { people: [], failed: false }
    const users = await this.clerk.search(q)
    if (!users) return { people: [], failed: true }
    if (!users.length) return { people: [], failed: false }
    const ids = users.map((u) => u.id)
    const [members, asked, seats] = await runAsSystem(() =>
      Promise.all([
        this.prisma.membership.findMany({
          where: {
            email: { in: users.flatMap((u) => u.emails) },
            NOT: { features: { isEmpty: true } },
          },
          select: { email: true },
        }),
        this.prisma.organizerRequest.findMany({
          where: { kind: 'feature_access', userId: { in: ids } },
          orderBy: { createdAt: 'desc' },
          select: { userId: true, feature: true },
        }),
        this.prisma.tripMember.findMany({
          where: { userId: { in: ids }, trip: { deletedAt: null, isSample: false } },
          select: { userId: true },
        }),
      ])
    )
    const memberEmails = new Set(members.map((m) => m.email))
    const title = (k: string | null) => PAID_FEATURES.find((f) => f.key === k)?.title
    const people = users.map((u) => {
      // A membership may be under any of their verified emails: that one is the email to show and change.
      const memberEmail = u.emails.find((e) => memberEmails.has(e))
      const feature = title(asked.find((r) => r.userId === u.id)?.feature ?? null)
      const trips = seats.filter((s) => s.userId === u.id).length
      const hint = memberEmail
        ? 'Already a member'
        : feature
          ? `Asked for ${feature}`
          : trips
            ? `Runs ${trips} ${trips === 1 ? 'trip' : 'trips'}`
            : 'Signed in'
      return { name: u.name, email: memberEmail ?? u.email, hint, isMember: Boolean(memberEmail) }
    })
    return { people, failed: false }
  }

  /** Every membership with features, for the Admin toolbox, with who last changed each by name. */
  async list(): Promise<Membership[]> {
    const rows = await this.prisma.membership.findMany({
      where: { NOT: { features: { isEmpty: true } } },
      orderBy: { updatedAt: 'desc' },
    })
    const names = await this.clerk.names([
      ...new Set(rows.flatMap((r) => (r.updatedByUserId ? [r.updatedByUserId] : []))),
    ])
    return rows.map((r) => ({
      email: r.email,
      features: [...grantedFeatures(r)],
      allFeatures: r.allFeatures,
      allOf: r.allOf,
      endsOn: day(r.endsOn),
      note: r.note,
      ended: hasEnded(day(r.endsOn)),
      updatedAt: r.updatedAt.toISOString(),
      updatedBy: r.updatedByUserId ? (names.get(r.updatedByUserId) ?? 'Unknown') : '',
    }))
  }

  /**
   * The admin adds a person (`isNew`: refused if they already have features) or changes their features. Which popups
   * they've seen is kept, so a feature they were shown isn't shown again; renewing a membership that had ended shows
   * them again, as a welcome back.
   */
  async set(
    email: string,
    input: MembershipInput,
    caller: Caller,
    isNew: boolean
  ): Promise<Membership[]> {
    const data = {
      features: input.features,
      ...(input.keep ?? allChosen(input.features)),
      endsOn: input.endsOn ? new Date(`${input.endsOn}T00:00:00Z`) : null,
      note: input.note,
      updatedAt: new Date(),
      updatedByUserId: caller.userId,
    }
    const existing = await this.prisma.membership.findUnique({ where: { email } })
    if (isNew && existing && existing.features.length)
      throw new ConflictException('This person is already a member. Change them in the list.')
    const renewed =
      existing !== null &&
      existing.features.length > 0 &&
      hasEnded(day(existing.endsOn)) &&
      !hasEnded(input.endsOn)
    try {
      await this.prisma.membership.upsert({
        where: { email },
        create: { email, ...data },
        update: { ...data, ...(renewed && { introsSeen: [] }) },
      })
    } catch (err) {
      // Two saves of a new person at once: the second becomes a change.
      if ((err as { code?: string }).code !== 'P2002') throw err
      await this.prisma.membership.update({ where: { email }, data })
    }
    return this.list()
  }

  /**
   * The admin takes a person's paid features away. The row stays, emptied, so Undo (or adding them again) remembers
   * which popups they've seen.
   */
  async remove(email: string): Promise<Membership[]> {
    const { count } = await this.prisma.membership.updateMany({
      where: { email, NOT: { features: { isEmpty: true } } },
      data: {
        features: [],
        allFeatures: false,
        allOf: [],
        endsOn: null,
        note: '',
        updatedAt: new Date(),
      },
    })
    if (!count) throw new NotFoundException('Membership not found')
    return this.list()
  }
}
