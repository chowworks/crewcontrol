import { randomBytes } from 'node:crypto'
import { runAsPublic } from '../core/tenant-context'
import type { PrismaService } from '../prisma/prisma.service'
import { GIFT_TOKEN } from '../trips/trip-input'
import type { GiftOccasion, PublicGift } from '../trips/trip-types'
import type { TripsService } from '../trips/trips.service'

/** A gift link as the database hands it out by its secret (gift_by_token): the email stays on the server. */
export interface GiftLinkRow {
  id: string
  tripId: string
  name: string
  note: string
  occasion: string
  surprise: boolean
  email: string | null
  giverName: string
  claimedAt: Date | null
  cancelledAt: Date | null
}

/** A new gift link's secret: 16 characters nobody can guess. */
export const newGiftToken = (): string => randomBytes(12).toString('base64url')

/** The gift behind a link's secret (issue #124), or null for a secret that isn't one. Runs as a public page. */
export async function findGift(prisma: PrismaService, token: string): Promise<GiftLinkRow | null> {
  if (!GIFT_TOKEN.test(token)) return null
  const [row] = await runAsPublic(
    () => prisma.$queryRaw<GiftLinkRow[]>`SELECT * FROM "gift_by_token"(${token})`
  )
  return row ?? null
}

/**
 * A gift link as the person who opens it sees it, before signing in: who it's for and from, the note, and the trip it
 * opens onto. Closed once cancelled, or once the trip no longer takes sign-ups (or isn't published); null for a secret
 * that isn't a gift.
 */
export async function publicGift(
  prisma: PrismaService,
  trips: TripsService,
  token: string
): Promise<PublicGift | null> {
  const gift = await findGift(prisma, token)
  if (!gift) return null
  const slug = await runAsPublic(() =>
    prisma.trip.findFirst({
      where: { id: gift.tripId, published: true, deletedAt: null },
      select: { slug: true },
    })
  )
  const trip = slug && (await runAsPublic(() => trips.getPublic(slug.slug)).catch(() => null))
  if (!trip) return null
  const closed = !!gift.cancelledAt || trip.signupsClosed || trip.saveTheDate || trip.sampleJoinOff
  // The notes the crew left (owner's decision, 2026-12-06): the person it's for reads them here, before signing in.
  const notes =
    gift.claimedAt || closed
      ? []
      : await runAsPublic(
          () => prisma.$queryRaw<{ authorName: string; body: string; createdAt: Date }[]>`
            SELECT * FROM "gift_notes_by_token"(${token})`
        )
  return {
    status: gift.claimedAt ? 'claimed' : closed ? 'closed' : 'open',
    name: gift.name,
    giverName: gift.giverName,
    note: gift.note,
    occasion: gift.occasion as GiftOccasion,
    surprise: gift.surprise,
    emailLocked: gift.email !== null,
    notes: notes.map((n) => ({
      authorName: n.authorName,
      body: n.body,
      createdAt: n.createdAt.toISOString(),
    })),
    trip: {
      slug: trip.slug,
      name: trip.name,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      coverUrl: trip.photos[0]?.url ?? null,
    },
  }
}
