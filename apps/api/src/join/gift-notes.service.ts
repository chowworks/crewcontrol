import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsPublic } from '../core/tenant-context'
import { PrismaService } from '../prisma/prisma.service'
import { shortName, toGiftNote } from '../trips/trip-mapper'
import type { GiftNotes, GiftOccasion, MyGift } from '../trips/trip-types'

/** A gift that takes notes, as trip_gift_notes_gifts hands it to a member or an accepted guest. */
interface NotesGiftRow {
  id: string
  name: string
  giverName: string
  occasion: string
  guestId: string | null
}

/** The gift a guest claimed, as my_gift hands it to them. */
interface MyGiftRow {
  id: string
  name: string
  giverName: string
  occasion: string
  note: string
  notesOn: boolean
}

/**
 * Notes for a gifted guest (owner's decisions, 2026-12-06): accepted guests leave notes for the person a gift is for
 * (and the trip's owners and organizers, going or not: 2026-12-10), everyone accepted on the trip reads them, and the person it's for reads theirs once they claim it (before that, on
 * their gift link: gift-link.ts). Authors remove their own; owners remove any (TripsService). The database decides
 * who reads and writes (migrations 20261206010000_gift_notes, 20261210010000_organizer_gift_notes); this only
 * shapes it.
 */
@Injectable()
export class GiftNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clerk: ClerkService
  ) {}

  /**
   * Each gift on the trip that takes notes, with its notes, for the caller: an accepted guest, or one of the trip's
   * owners and organizers (who read them on the trip page, and owners remove any there). None for anyone else.
   */
  async list(slug: string, caller: Caller): Promise<GiftNotes[]> {
    const tripId = await this.tripId(slug)
    const [mine, seat] = await Promise.all([
      this.myGuest(tripId, caller),
      this.prisma.tripMember.findFirst({
        where: { tripId, userId: caller.userId },
        select: { role: true },
      }),
    ])
    if (!mine && !seat) return []
    const gifts = await this.prisma.$queryRaw<NotesGiftRow[]>`
      SELECT * FROM "trip_gift_notes_gifts"(${tripId})`
    if (gifts.length === 0) return []
    const notes = await this.prisma.giftNote.findMany({
      where: { tripId, inviteId: { in: gifts.map((g) => g.id) } },
      orderBy: { createdAt: 'asc' },
    })
    return gifts.map((g) => {
      const forYou = !!mine && g.guestId === mine.id
      return {
        giftId: g.id,
        name: g.name.trim().split(/\s+/)[0] ?? g.name,
        giverName: g.giverName,
        occasion: g.occasion as GiftOccasion,
        forYou,
        canWrite: mine ? !forYou : !!seat,
        removeAny: seat?.role === 'owner',
        notes: notes.filter((n) => n.inviteId === g.id).map((n) => toGiftNote(n, caller.userId)),
      }
    })
  }

  /** The caller leaves a note on a gift, as their own accepted place on the trip. */
  async add(slug: string, giftId: string, body: string, caller: Caller): Promise<GiftNotes[]> {
    const tripId = await this.tripId(slug)
    const mine = await this.myGuest(tripId, caller)
    const seat = mine
      ? null
      : await this.prisma.tripMember.findFirst({
          where: { tripId, userId: caller.userId },
          select: { id: true },
        })
    if (!mine && !seat)
      throw new ForbiddenException('Only people on the trip and its organizers can leave a note')
    const gift = (await this.list(slug, caller)).find((g) => g.giftId === giftId)
    if (!gift) throw new NotFoundException('That gift doesn’t take notes')
    if (!gift.canWrite)
      throw new BadRequestException('This gift is yours: your crew writes the notes')
    await this.prisma.giftNote.create({
      data: {
        tripId,
        inviteId: giftId,
        // An organizer who isn't going writes as themselves, by the name they signed in with.
        guestId: mine?.id ?? null,
        authorUserId: caller.userId,
        authorName: mine
          ? shortName(mine.firstName, mine.lastName)
          : await this.memberName(caller.userId),
        body,
      },
    })
    return this.list(slug, caller)
  }

  /**
   * The gift the caller claimed on this trip, for their gift video (issue #147), or null. Only their own gift
   * (my_gift); the crew's notes come only when the gift takes notes.
   */
  async mine(slug: string): Promise<{ gift: MyGift | null }> {
    const tripId = await this.tripId(slug)
    const [row] = await this.prisma.$queryRaw<MyGiftRow[]>`SELECT * FROM "my_gift"(${tripId})`
    if (!row) return { gift: null }
    const notes = row.notesOn
      ? await this.prisma.giftNote.findMany({
          where: { tripId, inviteId: row.id },
          orderBy: { createdAt: 'asc' },
          select: { authorName: true, body: true },
        })
      : []
    return {
      gift: {
        name: row.name.trim().split(/\s+/)[0] ?? row.name,
        giverName: row.giverName,
        occasion: row.occasion as GiftOccasion,
        note: row.note,
        notes,
      },
    }
  }

  /**
   * Removes a note: the caller's own, or any on a trip they own. The database decides which (GiftNote's delete
   * policy). Already gone: nothing to do.
   */
  async remove(slug: string, noteId: string, caller: Caller): Promise<GiftNotes[]> {
    const tripId = await this.tripId(slug)
    await this.prisma.giftNote.deleteMany({ where: { id: noteId, tripId } })
    return this.list(slug, caller)
  }

  /** An organizer's name for their note, "First L." from their sign-in. */
  private async memberName(userId: string): Promise<string> {
    const { name } = await this.clerk.contact(userId)
    const [first = '', ...rest] = name.trim().split(/\s+/)
    return first ? shortName(first, rest.join(' ')) : 'Trip organizer'
  }

  private async tripId(slug: string): Promise<string> {
    const trip = await runAsPublic(() =>
      this.prisma.trip.findFirst({ where: { slug, deletedAt: null }, select: { id: true } })
    )
    if (!trip) throw new NotFoundException('Trip not found')
    return trip.id
  }

  /** The caller's own place on the trip, when they're accepted on it. */
  private myGuest(tripId: string, caller: Caller) {
    return this.prisma.guest.findFirst({
      where: { tripId, userId: caller.userId, status: 'approved' },
      select: { id: true, firstName: true, lastName: true },
    })
  }
}

/** A note's words: 1 to 1,000 characters once trimmed. */
export function parseGiftNote(raw: unknown): string {
  const body = (raw as { body?: unknown } | null)?.body
  if (typeof body !== 'string' || body.trim().length === 0)
    throw new BadRequestException('Write a note first')
  if (body.trim().length > 1000)
    throw new BadRequestException('Keep the note under 1,000 characters')
  return body.trim()
}
