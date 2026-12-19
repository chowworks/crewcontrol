import { randomUUID } from 'node:crypto'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsSystem } from '../core/tenant-context'
import { MembershipsService } from '../memberships/memberships.service'
import { dateRange } from '../messaging/email-context'
import { EmailsService } from '../messaging/emails.service'
import { PrismaService } from '../prisma/prisma.service'
import {
  MAX_IMPORTED_PEOPLE,
  type ImportPeopleResult,
  type ImportedPersonInput,
  type InviteTrip,
  PeopleInviteInput,
  PeopleInviteResult,
  StopInvitesView,
  YourPerson,
  YourPersonStatus,
  YourPersonTrip,
  YourPeopleView,
} from '../trips/trip-types'

/** The most people one invite goes to. */
export const MAX_INVITES_AT_ONCE = 100

const webUrl = () => (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',')[0].trim()
const today = () => new Date().toISOString().slice(0, 10)

/** Where a guest stands, in Trip Control's words. */
export function guestStatus(g: {
  status: string
  droppedOutAt: Date | null
  waitlistedAt: Date | null
}): YourPersonStatus {
  // A guest who dropped out is turned down with the day they dropped out (Guest_drop_out_check).
  if (g.droppedOutAt) return 'dropped_out'
  if (g.status === 'approved') return 'accepted'
  if (g.status === 'declined') return 'declined'
  return g.waitlistedAt ? 'waitlist' : 'pending'
}

type Entry = {
  email: string
  firstName: string
  lastName: string
  phone: string
  at: Date
  /** Null for someone the organizer imported. */
  trip: YourPersonTrip | null
  /** Emails to this row bounced or were marked spam. */
  emailProblem?: string | null
}

/**
 * Folds guest, Interested-list and imported rows into one person per email: the name and phone from their latest row (a
 * phone left blank doesn't hide an earlier one), and each trip once, a guest row winning over an Interested one.
 */
export function foldPeople(entries: Entry[]): Omit<YourPerson, 'invitedTripIds' | 'stopped'>[] {
  const byEmail = new Map<string, Omit<YourPerson, 'invitedTripIds' | 'stopped'> & { at: Date }>()
  for (const e of [...entries].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const key = e.email.trim().toLowerCase()
    if (!key) continue
    const p = byEmail.get(key) ?? {
      id: key,
      email: key,
      firstName: '',
      lastName: '',
      phone: '',
      trips: [],
      cantEmail: false,
      imported: false,
      at: e.at,
    }
    p.firstName = e.firstName || p.firstName
    p.lastName = e.lastName || p.lastName
    p.phone = e.phone || p.phone
    p.at = e.at
    // A bounce or spam complaint on any of their rows: invites (bulk email) never go to them.
    p.cantEmail = p.cantEmail || Boolean(e.emailProblem)
    const trip = e.trip
    if (!trip) p.imported = true
    else {
      const same = p.trips.findIndex((t) => t.tripId === trip.tripId)
      if (same < 0) p.trips.push(trip)
      else if (p.trips[same].status === 'interested') p.trips[same] = trip
    }
    byEmail.set(key, p)
  }
  return [...byEmail.values()].map((p) => ({
    id: p.id,
    email: p.email,
    firstName: p.firstName,
    lastName: p.lastName,
    phone: p.phone,
    cantEmail: p.cantEmail,
    imported: p.imported,
    trips: p.trips.sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? '')),
  }))
}

/**
 * Your people (issue #183; owner's decisions, 2026-12-18): everyone on the guest lists and Interested lists of the trips
 * the caller OWNS, one row per email, and inviting them to another trip the caller owns. A paid feature. Organizers who
 * only help run a trip see none of its people here, so nobody can collect another owner's guests. Reads go through the
 * caller's own trip policies, so nothing becomes readable that wasn't; only the invite records are written as trusted
 * work, so an organizer can never undo someone's "Stop invites".
 */
@Injectable()
export class YourPeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clerk: ClerkService,
    private readonly emails: EmailsService,
    private readonly memberships: MembershipsService
  ) {}

  async view(caller: Caller): Promise<YourPeopleView> {
    if (!(await this.memberships.has(caller.userId, 'your_people')))
      return { has: false, people: [], inviteTrips: [], importsLeft: 0 }
    const trips = await this.ownedTrips(caller)
    const [people, contacts, imported] = await Promise.all([
      this.peopleOf(
        trips.map((t) => t.id),
        caller
      ),
      // Never the stop link's secret: an organizer must not be able to undo someone's Stop invites.
      this.prisma.inviteContact.findMany({
        where: { userId: caller.userId },
        select: { email: true, invitedTripIds: true, stoppedAt: true },
      }),
      // Removed people count too: removing someone never makes room to import more.
      this.prisma.importedPerson.count({ where: { userId: caller.userId } }),
    ])
    const byEmail = new Map(contacts.map((c) => [c.email, c]))
    const tripIds = new Set(trips.map((t) => t.id))
    return {
      has: true,
      people: people.map((p) => {
        const c = byEmail.get(p.email)
        return {
          ...p,
          invitedTripIds: (c?.invitedTripIds ?? []).filter((id) => tripIds.has(id)),
          stopped: Boolean(c?.stoppedAt),
        }
      }),
      inviteTrips: trips
        .filter(canInviteTo)
        .map((t): InviteTrip => ({ id: t.id, name: t.name, startDate: t.startDate || null })),
      importsLeft: Math.max(0, MAX_IMPORTED_PEOPLE - imported),
    }
  }

  /**
   * Emails each ticked person an invite to one of the caller's trips. Only people on Your people: the server works the
   * list out again, so the emails sent can never be anyone else's. Leaves out who is already on the trip, who was
   * invited to it before, and who stopped invites from this organizer, and says how many.
   */
  async invite(input: PeopleInviteInput, caller: Caller): Promise<PeopleInviteResult> {
    if (!(await this.memberships.has(caller.userId, 'your_people')))
      throw new BadRequestException('Your people is a paid feature. See Your Membership.')
    const trips = await this.ownedTrips(caller)
    const trip = trips.find((t) => t.id === input.tripId)
    if (!trip) throw new NotFoundException('Trip not found')
    if (!canInviteTo(trip))
      throw new BadRequestException('Publish the trip first, and pick one that hasn’t ended.')
    const people = new Map(
      (
        await this.peopleOf(
          trips.map((t) => t.id),
          caller
        )
      ).map((p) => [p.email, p])
    )
    const ticked = [...new Set(input.emails.map((e) => e.trim().toLowerCase()))]
      .map((e) => people.get(e))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
    const emails = ticked.map((p) => p.email)
    const contacts = new Map(
      (
        await this.prisma.inviteContact.findMany({
          where: { userId: caller.userId, email: { in: emails } },
          select: { email: true, stoppedAt: true, invitedTripIds: true },
        })
      ).map((c) => [c.email, c])
    )
    // Invited to this trip already, by any of its owners (trusted work: a co-owner's rows), so nobody gets it twice.
    const invitedBefore = new Set(
      (
        await runAsSystem(() =>
          this.prisma.inviteContact.findMany({
            where: { email: { in: emails }, invitedTripIds: { has: trip.id } },
            select: { email: true },
          })
        )
      ).map((c) => c.email)
    )
    const result: PeopleInviteResult = {
      sent: 0,
      alreadyOn: 0,
      alreadyInvited: 0,
      stopped: 0,
      failed: 0,
    }
    const me = await this.clerk.contact(caller.userId)
    const organizerName = me.name || trip.organizerName || 'Your organizer'
    for (const p of ticked) {
      const c = contacts.get(p.email)
      if (p.trips.some((t) => t.tripId === trip.id)) result.alreadyOn++
      else if (c?.stoppedAt) result.stopped++
      else if (invitedBefore.has(p.email)) result.alreadyInvited++
      else if (p.cantEmail) result.failed++
      else {
        // Trusted work: the record that holds their "Stop invites" secret, which the organizer can't write. Claiming
        // the trip before sending means two sends at once (a double tap, two tabs) email them only once.
        const row = await runAsSystem(async () => {
          const r = await this.prisma.inviteContact.upsert({
            where: { userId_email: { userId: caller.userId, email: p.email } },
            create: { userId: caller.userId, email: p.email },
            update: {},
          })
          const { count } = await this.prisma.inviteContact.updateMany({
            where: { id: r.id, stoppedAt: null, NOT: { invitedTripIds: { has: trip.id } } },
            data: { invitedTripIds: { push: trip.id }, lastInvitedAt: new Date() },
          })
          return count === 1 ? r : null
        })
        if (!row) {
          result.alreadyInvited++
          continue
        }
        const sent = await this.emails.sendPeopleInvite(
          {
            firstName: p.firstName || 'there',
            organizerName,
            tripName: trip.name,
            dates: trip.startDate && trip.endDate ? dateRange(trip.startDate, trip.endDate) : '',
            link: `${webUrl()}/t/${trip.slug}`,
            pastTripName: pastTrip(p.trips) ?? '',
          },
          `${webUrl()}/stop-invites/${row.token}`,
          p.email,
          me.email || undefined,
          trip.id
        )
        if (!sent) {
          // Not sent: let go of the claim, so they can be invited again.
          await runAsSystem(async () => {
            const now = await this.prisma.inviteContact.findUnique({ where: { id: row.id } })
            if (now)
              await this.prisma.inviteContact.update({
                where: { id: row.id },
                data: { invitedTripIds: now.invitedTripIds.filter((id) => id !== trip.id) },
              })
          })
          result.failed++
          continue
        }
        result.sent++
      }
    }
    return result
  }

  /**
   * Adds a small list of people to the caller's Your people (owner's decision, 2026-12-18): at most
   * MAX_IMPORTED_PEOPLE imported in all, ever (owner's decision, 2026-12-19: removing people doesn't make room for
   * more); a bigger list is emailed in. Anyone already on the list is left out; someone removed comes back without
   * using a new spot.
   */
  async importPeople(rows: ImportedPersonInput[], caller: Caller): Promise<ImportPeopleResult> {
    if (!(await this.memberships.has(caller.userId, 'your_people')))
      throw new BadRequestException('Your people is a paid feature. See Your Membership.')
    const trips = await this.ownedTrips(caller)
    const onList = new Set(
      (
        await this.peopleOf(
          trips.map((t) => t.id),
          caller
        )
      ).map((p) => p.email)
    )
    const fresh = new Map<string, ImportedPersonInput>()
    for (const r of rows) if (!onList.has(r.email) && !fresh.has(r.email)) fresh.set(r.email, r)
    const removed = await this.prisma.importedPerson.findMany({
      where: { userId: caller.userId, email: { in: [...fresh.keys()] }, removedAt: { not: null } },
      select: { email: true },
    })
    const back = removed.map((r) => r.email)
    const used = await this.prisma.importedPerson.count({ where: { userId: caller.userId } })
    const brandNew = fresh.size - back.length
    if (used + brandNew > MAX_IMPORTED_PEOPLE)
      throw new BadRequestException(
        `You can import ${MAX_IMPORTED_PEOPLE} people in all, and have ${Math.max(0, MAX_IMPORTED_PEOPLE - used)} left. ` +
          'For a bigger list, tap Request an import and email it to us.'
      )
    // Trusted work: bringing back someone removed is a change only trusted work makes.
    for (const email of back) {
      const r = fresh.get(email)!
      await runAsSystem(() =>
        this.prisma.importedPerson.updateMany({
          where: { userId: caller.userId, email },
          data: { firstName: r.firstName, lastName: r.lastName, phone: r.phone, removedAt: null },
        })
      )
      fresh.delete(email)
    }
    const { count } = await this.prisma.importedPerson.createMany({
      data: [...fresh.values()].map((r) => ({ ...r, userId: caller.userId })),
      skipDuplicates: true,
    })
    const added = count + back.length
    return { added, alreadyOnList: rows.length - added }
  }

  /**
   * Takes someone the caller imported off their list. Their name and phone go; the email stays, hidden, so they still
   * count toward MAX_IMPORTED_PEOPLE. Trusted work, so an organizer can't rewrite the row into someone new.
   */
  async removeImported(email: string, caller: Caller): Promise<void> {
    const { count } = await runAsSystem(() =>
      this.prisma.importedPerson.updateMany({
        where: { userId: caller.userId, email: email.trim().toLowerCase(), removedAt: null },
        data: { firstName: '', lastName: '', phone: '', removedAt: new Date() },
      })
    )
    if (count === 0) throw new NotFoundException('They aren’t on your imported list')
  }

  /** The "Stop invites" page: whose invites they'd stop. Trusted work: the link's secret names the row. */
  async stopView(token: string): Promise<StopInvitesView> {
    const row = await runAsSystem(() =>
      this.prisma.inviteContact.findUnique({
        where: { token },
        select: { userId: true, stoppedAt: true },
      })
    )
    if (!row) throw new NotFoundException('This link doesn’t work any more')
    const person = (await this.clerk.people([row.userId])).get(row.userId)
    return {
      organizerName: person?.name || 'this organizer',
      stopped: row.stoppedAt !== null,
      token,
    }
  }

  /**
   * Stops invites from this organizer to this email, or lets them come again. Stopping gives the row a new secret,
   * shown only on the page that stopped it: the old link, which the organizer may hold from a quoted reply, can't
   * undo it.
   */
  async setStopped(token: string, stopped: boolean): Promise<StopInvitesView> {
    await this.stopView(token)
    const next = stopped ? randomUUID() : token
    await runAsSystem(() =>
      this.prisma.inviteContact.update({
        where: { token },
        data: { stoppedAt: stopped ? new Date() : null, token: next },
      })
    )
    return this.stopView(next)
  }

  /** The trips the caller owns (never ones they only help run), not deleted, newest first. */
  private ownedTrips(caller: Caller) {
    return this.prisma.trip.findMany({
      where: {
        deletedAt: null,
        isSample: false,
        members: { some: { userId: caller.userId, role: 'owner' } },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        startDate: true,
        endDate: true,
        published: true,
        organizerName: true,
      },
      orderBy: { startDate: 'desc' },
    })
  }

  /** Everyone on these trips' guest lists and Interested lists, but the caller, one row per email. */
  private async peopleOf(tripIds: string[], caller: Caller) {
    const [guests, interested, trips, imported] = await Promise.all([
      this.prisma.guest.findMany({
        where: { tripId: { in: tripIds } },
        select: {
          tripId: true,
          userId: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          emailProblem: true,
          status: true,
          droppedOutAt: true,
          waitlistedAt: true,
          organizerGoingAt: true,
          createdAt: true,
        },
      }),
      this.prisma.tripInterest.findMany({
        where: { tripId: { in: tripIds } },
        select: {
          tripId: true,
          userId: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          createdAt: true,
        },
      }),
      this.prisma.trip.findMany({
        where: { id: { in: tripIds } },
        select: { id: true, name: true, startDate: true },
      }),
      this.prisma.importedPerson.findMany({ where: { userId: caller.userId, removedAt: null } }),
    ])
    const tripOf = new Map(trips.map((t) => [t.id, t]))
    const tripLine = (id: string, status: YourPersonStatus): YourPersonTrip => {
      const t = tripOf.get(id)!
      return { tripId: id, tripName: t.name, startDate: t.startDate || null, status }
    }
    const entries: Entry[] = [
      // An organizer going on their own trip is one of its runners, not one of the caller's people.
      ...guests
        .filter((g) => g.userId !== caller.userId && !g.organizerGoingAt)
        .map((g) => ({ ...g, at: g.createdAt, trip: tripLine(g.tripId, guestStatus(g)) })),
      ...interested
        .filter((i) => i.userId !== caller.userId)
        .map((i) => ({ ...i, at: i.createdAt, trip: tripLine(i.tripId, 'interested') })),
      // Imported rows count as the oldest, so the name someone gave on a trip wins over the one imported.
      ...imported.map((i) => ({ ...i, at: new Date(0), trip: null })),
    ]
    return foldPeople(entries)
  }
}

/**
 * The trip the invite's footer names as one they were on: the latest they went on (or dropped out of), else the latest
 * of any.
 */
export function pastTrip(trips: YourPersonTrip[]): string | undefined {
  return (trips.find((t) => t.status === 'accepted' || t.status === 'dropped_out') ?? trips[0])
    ?.tripName
}

/** A trip people can be invited to: published, and not over (or with no dates yet). */
function canInviteTo(t: { published: boolean; endDate: string }): boolean {
  return t.published && (!t.endDate || t.endDate >= today())
}
