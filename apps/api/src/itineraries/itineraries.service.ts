import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsSystem } from '../core/tenant-context'
import { daysWithPhotoLinks, isPhotoRef, photoBucket } from '../photos/photo-bucket'
import { allPhotosOf, itineraryDaysOf } from '../trips/trip-mapper'
import { EmailsService } from '../messaging/emails.service'
import { PrismaService } from '../prisma/prisma.service'
import type {
  ItineraryDay,
  ItineraryShareInput,
  SavedItinerary,
  SavedItineraryInput,
} from '../trips/trip-types'

/** How many itineraries one person keeps in their list, shared ones included. */
export const MAX_SAVED_ITINERARIES = 100
/** How many shared copies may wait for one email, so nobody can flood someone's list (owner's decision, 2026-12-19). */
export const MAX_WAITING_PER_EMAIL = 5

type Row = {
  id: string
  title: string
  days: Prisma.JsonValue
  sharedByName: string | null
  managed: boolean
  sharedFromId: string | null
  createdAt: Date
}

const daysLine = (n: number) => `${n} day${n === 1 ? '' : 's'}`

/**
 * Itineraries organizers save to their own lists (issue #174; owner's decisions, 2026-12-18 and 2026-12-19). Each
 * belongs to a person, never a trip, and the database keeps every row to its owner (migration
 * 20261219010000_itineraries). Adding one to a trip is the trip editor's copy, saved with the trip. Sharing, by email,
 * gives another organizer either their own copy to change, or a managed copy: read-only for them, its days read from
 * the sharer's itinerary, so it follows the sharer's changes until they stop sharing or delete it.
 */
@Injectable()
export class ItinerariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clerk: ClerkService,
    private readonly emails: EmailsService
  ) {}

  /** The caller's list, newest first, with copies shared to any of their verified emails taken in first. */
  async list(caller: Caller): Promise<SavedItinerary[]> {
    await this.claimShared(caller)
    const rows = await this.prisma.savedItinerary.findMany({
      where: { userId: caller.userId },
      orderBy: { createdAt: 'desc' },
    })
    const sourceIds = rows.flatMap((r) => (r.managed && r.sharedFromId ? [r.sharedFromId] : []))
    // Trusted work: a managed copy's days are the sharer's, which the caller's own policies can't read. Only sources
    // of rows the caller owns, which the API wrote when the sharer shared them.
    const sources =
      sourceIds.length === 0
        ? []
        : await runAsSystem(() =>
            this.prisma.savedItinerary.findMany({
              where: { id: { in: sourceIds } },
              select: { id: true, title: true, days: true },
            })
          )
    const byId = new Map(sources.map((s) => [s.id, s]))
    const sharedWith = await this.sharedWith(
      rows.filter((r) => !r.managed).map((r) => r.id),
      caller
    )
    const out: SavedItinerary[] = []
    for (const r of rows) {
      if (!r.managed) {
        out.push(await toSaved(r, r, sharedWith.get(r.id) ?? []))
        continue
      }
      const source = r.sharedFromId ? byId.get(r.sharedFromId) : undefined
      // Its sharer deleted it a moment ago: it goes with the next delete; until then it isn't shown.
      if (source) out.push(await toSaved(r, source, []))
    }
    return out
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
    return toSaved(row, row, [])
  }

  /** Replaces one of the caller's own itineraries with the trip's days; managed copies of it follow. */
  async update(id: string, input: SavedItineraryInput, caller: Caller): Promise<SavedItinerary> {
    const row = await this.prisma.savedItinerary.findFirst({
      where: { id, userId: caller.userId },
    })
    if (!row) throw new NotFoundException('Itinerary not found')
    if (row.managed)
      throw new BadRequestException(
        `${row.sharedByName ?? 'Another organizer'} manages this one. Make your own copy to change it.`
      )
    await this.ownPhotosOnly(input.days, caller)
    const saved = await this.prisma.savedItinerary.update({
      where: { id },
      data: { title: input.title, days: input.days as unknown as Prisma.InputJsonValue },
    })
    return toSaved(saved, saved, (await this.sharedWith([id], caller)).get(id) ?? [])
  }

  /** Deletes one of the caller's itineraries, and the managed copies they shared of it. */
  async remove(id: string, caller: Caller): Promise<void> {
    const { count } = await this.prisma.savedItinerary.deleteMany({
      where: { id, userId: caller.userId },
    })
    if (count === 0) throw new NotFoundException('Itinerary not found')
    // Trusted work: the managed copies are other people's rows. Only ones this caller shared of this itinerary.
    await runAsSystem(() =>
      this.prisma.savedItinerary.deleteMany({
        where: { sharedFromId: id, sharedById: caller.userId, managed: true },
      })
    )
  }

  /**
   * Shares one of the caller's own itineraries with the organizer at `email`: their own copy, or a managed one. It
   * waits under the email until they open Your itineraries signed in with it. The first share of this itinerary with
   * this email emails them; sharing it the same way again changes nothing.
   */
  async share(id: string, input: ItineraryShareInput, caller: Caller): Promise<void> {
    const { email, managed } = input
    // Read as the caller: only their own itinerary can be shared.
    const source = await this.prisma.savedItinerary.findFirst({
      where: { id, userId: caller.userId },
    })
    if (!source) throw new NotFoundException('Itinerary not found')
    if (source.managed)
      throw new BadRequestException('Make your own copy first, then share that one.')
    const before = await runAsSystem(() =>
      this.prisma.savedItinerary.findMany({
        where: { sharedFromId: id, sharedById: caller.userId, sharedTo: email },
        select: { managed: true },
      })
    )
    if (before.some((b) => b.managed === managed)) return
    const waiting = await runAsSystem(() =>
      this.prisma.savedItinerary.count({ where: { email, userId: null } })
    )
    if (waiting >= MAX_WAITING_PER_EMAIL)
      throw new BadRequestException(
        'They have a lot of shared itineraries waiting already. Ask them to sign in and open Your itineraries first.'
      )
    const by = await this.clerk.contact(caller.userId)
    // Trusted work: the copy has no owner until they claim it, which the caller's own policies can't write.
    await runAsSystem(() =>
      this.prisma.savedItinerary.create({
        data: {
          email,
          title: source.title,
          // A managed copy reads the sharer's days, so it keeps none (and no photos) of its own.
          days: (managed ? [] : source.days) as Prisma.InputJsonValue,
          sharedByName: by.name || null,
          sharedById: caller.userId,
          sharedFromId: id,
          sharedTo: email,
          managed,
        },
      })
    )
    if (before.length > 0) return
    const signedUp = Boolean(await this.clerk.userIdByEmail(email))
    const web = (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',')[0].trim()
    await this.emails.sendItineraryShared(
      {
        sharerName: by.name || by.email || 'A Travel HQ organizer',
        title: source.title,
        days: daysLine(itineraryDaysOf(source.days).length),
        managed,
        email,
        signedUp,
        link: signedUp ? `${web}/organize/itineraries` : `${web}/sign-up`,
      },
      by.email || undefined
    )
  }

  /** Takes the managed copy the caller shared with `email` off that person's list. Their trips keep their copies. */
  async stopSharing(id: string, email: string, caller: Caller): Promise<void> {
    const source = await this.prisma.savedItinerary.findFirst({
      where: { id, userId: caller.userId },
      select: { id: true },
    })
    if (!source) throw new NotFoundException('Itinerary not found')
    await runAsSystem(() =>
      this.prisma.savedItinerary.deleteMany({
        where: { sharedFromId: id, sharedById: caller.userId, sharedTo: email, managed: true },
      })
    )
  }

  /** Turns a managed copy into the caller's own, with the sharer's days as they are now. */
  async ownCopy(id: string, caller: Caller): Promise<SavedItinerary> {
    const row = await this.prisma.savedItinerary.findFirst({
      where: { id, userId: caller.userId, managed: true },
    })
    if (!row?.sharedFromId) throw new NotFoundException('Itinerary not found')
    const from = row.sharedFromId
    const source = await runAsSystem(() =>
      this.prisma.savedItinerary.findUnique({ where: { id: from } })
    )
    if (!source) throw new NotFoundException('It isn’t shared with you anymore.')
    const saved = await this.prisma.savedItinerary.update({
      where: { id },
      data: { managed: false, title: source.title, days: source.days as Prisma.InputJsonValue },
    })
    return toSaved(saved, saved, [])
  }

  /** The emails each of these (the caller's own) itineraries is shared with as a managed copy, oldest first. */
  private async sharedWith(ids: string[], caller: Caller): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>()
    if (ids.length === 0) return out
    // Trusted work: the copies are other people's rows; only the caller's own shares of the caller's own itineraries.
    const copies = await runAsSystem(() =>
      this.prisma.savedItinerary.findMany({
        where: { sharedFromId: { in: ids }, sharedById: caller.userId, managed: true },
        select: { sharedFromId: true, sharedTo: true },
        orderBy: { createdAt: 'asc' },
      })
    )
    for (const c of copies) {
      if (!c.sharedFromId || !c.sharedTo) continue
      const list = out.get(c.sharedFromId) ?? []
      if (!list.includes(c.sharedTo)) list.push(c.sharedTo)
      out.set(c.sharedFromId, list)
    }
    return out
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

/** A row as the list shows it; a managed copy takes its title and days from the itinerary it follows. */
async function toSaved(
  row: Row,
  content: { title: string; days: Prisma.JsonValue },
  sharedWith: string[]
): Promise<SavedItinerary> {
  return {
    id: row.id,
    title: content.title,
    days: await daysWithPhotoLinks(itineraryDaysOf(content.days)),
    sharedByName: row.sharedByName,
    managed: row.managed,
    sharedWith,
    createdAt: row.createdAt.toISOString(),
  }
}
