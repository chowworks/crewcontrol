import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsSystem } from '../core/tenant-context'
import { daysWithPhotoLinks } from '../photos/photo-bucket'
import { PrismaService } from '../prisma/prisma.service'
import type { ItineraryDay, SavedItinerary, SavedItineraryInput } from '../trips/trip-types'

/** How many itineraries one person keeps in their list, shared ones included. */
export const MAX_SAVED_ITINERARIES = 100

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
    await runAsSystem(() =>
      this.prisma.savedItinerary.updateMany({
        where: { email: { in: emails }, userId: null },
        data: { userId: caller.userId, email: null },
      })
    )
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
    days: await daysWithPhotoLinks((row.days as unknown as ItineraryDay[] | null) ?? []),
    sharedByName: row.sharedByName,
    createdAt: row.createdAt.toISOString(),
  }
}
