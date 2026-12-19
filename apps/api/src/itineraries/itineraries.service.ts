import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsSystem } from '../core/tenant-context'
import { daysWithPhotoLinks, isPhotoRef, photoBucket } from '../photos/photo-bucket'
import { allPhotosOf, itineraryDaysOf } from '../trips/trip-mapper'
import { PrismaService } from '../prisma/prisma.service'
import type { ItineraryDay, SavedItinerary, SavedItineraryInput } from '../trips/trip-types'

/** How many itineraries one person keeps in their list, shared ones included. */
export const MAX_SAVED_ITINERARIES = 100
/** How many shared copies may wait for one email, so nobody can flood someone's list. */
export const MAX_WAITING_PER_EMAIL = 20

type Row = {
  id: string
  title: string
  days: Prisma.JsonValue
  sharedByName: string | null
  createdAt: Date
}

/**
 * Itineraries organizers save to their own lists (issue #174; owner's decisions, 2026-12-18). Each belongs to a person,
 * never a trip, and the database keeps every row to its owner (migration 20261219010000_itineraries). Adding one to a
 * trip is the trip editor's copy, saved with the trip. Sharing gives another organizer their own copy, by email.
 */
@Injectable()
export class ItinerariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clerk: ClerkService
  ) {}

  /** The caller's list, newest first, with copies shared to any of their verified emails taken in first. */
  async list(caller: Caller): Promise<SavedItinerary[]> {
    await this.claimShared(caller)
    const rows = await this.prisma.savedItinerary.findMany({
      where: { userId: caller.userId },
      orderBy: { createdAt: 'desc' },
    })
    return Promise.all(rows.map(toSaved))
  }

  async save(input: SavedItineraryInput, caller: Caller): Promise<SavedItinerary> {
    await this.roomFor(caller.userId)
    await this.ownPhotosOnly(input.days, caller)
    const row = await this.prisma.savedItinerary.create({
      data: {
        userId: caller.userId,
        title: input.title,
        days: input.days as unknown as Prisma.InputJsonValue,
      },
    })
    return toSaved(row)
  }

  async remove(id: string, caller: Caller): Promise<void> {
    const { count } = await this.prisma.savedItinerary.deleteMany({
      where: { id, userId: caller.userId },
    })
    if (count === 0) throw new NotFoundException('Itinerary not found')
  }

  /**
   * Gives the organizer with `email` their own copy of one of the caller's itineraries (a copy, never a live link). It
   * waits under the email until they open Your itineraries signed in with it. No email is sent.
   */
  async share(id: string, email: string, caller: Caller): Promise<void> {
    // Read as the caller: only their own itinerary can be shared.
    const source = await this.prisma.savedItinerary.findFirst({
      where: { id, userId: caller.userId },
    })
    if (!source) throw new NotFoundException('Itinerary not found')
    const waiting = await runAsSystem(() =>
      this.prisma.savedItinerary.count({ where: { email, userId: null } })
    )
    if (waiting >= MAX_WAITING_PER_EMAIL)
      throw new BadRequestException(
        'They have a lot of shared itineraries waiting already. Ask them to sign in and open Your itineraries first.'
      )
    const sharedByName = (await this.clerk.contact(caller.userId)).name || null
    // Trusted work: the copy has no owner until they claim it, which the caller's own policies can't write.
    await runAsSystem(() =>
      this.prisma.savedItinerary.create({
        data: {
          email,
          title: source.title,
          days: source.days as Prisma.InputJsonValue,
          sharedByName,
        },
      })
    )
  }

  /** Copies shared to the caller's verified emails become theirs (as trip invites do, PeopleService.claimInvites). */
  private async claimShared(caller: Caller): Promise<void> {
    const emails = (await this.clerk.verifiedEmails(caller.userId)).map((e) => e.toLowerCase())
    if (emails.length === 0) return
    // Only as many as fit in their list; the rest keep waiting until they delete some.
    const room =
      MAX_SAVED_ITINERARIES -
      (await this.prisma.savedItinerary.count({ where: { userId: caller.userId } }))
    if (room <= 0) return
    await runAsSystem(async () => {
      const waiting = await this.prisma.savedItinerary.findMany({
        where: { email: { in: emails }, userId: null },
        orderBy: { createdAt: 'asc' },
        take: room,
        select: { id: true },
      })
      if (waiting.length === 0) return
      await this.prisma.savedItinerary.updateMany({
        where: { id: { in: waiting.map((w) => w.id) }, userId: null },
        data: { userId: caller.userId, email: null },
      })
    })
  }

  /**
   * A saved itinerary keeps only photos the caller already has: ones on a trip they help run, or in an itinerary they
   * saved. So nobody saves a photo they only saw as a guest (it would outlive that trip), or a picture from anywhere.
   */
  private async ownPhotosOnly(days: ItineraryDay[], caller: Caller): Promise<void> {
    const given = days.flatMap((d) => d.photos.map((p) => p.url))
    if (given.length === 0) return
    const [trips, saved] = await Promise.all([
      this.prisma.trip.findMany({
        where: { deletedAt: null, members: { some: { userId: caller.userId } } },
        select: { photos: true, sections: true, itinerary: true },
      }),
      this.prisma.savedItinerary.findMany({
        where: { userId: caller.userId },
        select: { days: true },
      }),
    ])
    const known = new Set([
      ...trips.flatMap((t) => allPhotosOf(t).map((p) => p.url)),
      ...saved.flatMap((s) => itineraryDaysOf(s.days).flatMap((d) => d.photos.map((p) => p.url))),
    ])
    const bucket = photoBucket()
    // A photo just uploaded in the editor isn't on the trip until it saves: one in the bucket that no trip or saved
    // itinerary names yet is new, so it's the caller's own.
    for (const url of given)
      if (!known.has(url) && !(bucket && isPhotoRef(url) && !(await this.namedAnywhere(url))))
        throw new BadRequestException(
          'Save the trip first, then save its itinerary: one of its photos isn’t on your trips.'
        )
  }

  /** Whether any trip or saved itinerary names this photo reference (trusted work: it reads across everyone). */
  private async namedAnywhere(ref: string): Promise<boolean> {
    const [{ used }] = await runAsSystem(
      () =>
        this.prisma.$queryRaw<{ used: boolean }[]>`
        SELECT EXISTS (SELECT 1 FROM "Trip"
          WHERE strpos("photos"::text || "sections"::text || "itinerary"::text, ${ref}) > 0)
          OR EXISTS (SELECT 1 FROM "SavedItinerary" WHERE strpos("days"::text, ${ref}) > 0) AS used`
    )
    return used
  }

  private async roomFor(userId: string): Promise<void> {
    const count = await this.prisma.savedItinerary.count({ where: { userId } })
    if (count >= MAX_SAVED_ITINERARIES)
      throw new BadRequestException(
        `You can keep ${MAX_SAVED_ITINERARIES} itineraries. Delete one to save another.`
      )
  }
}

async function toSaved(row: Row): Promise<SavedItinerary> {
  return {
    id: row.id,
    title: row.title,
    days: await daysWithPhotoLinks(itineraryDaysOf(row.days)),
    sharedByName: row.sharedByName,
    createdAt: row.createdAt.toISOString(),
  }
}
