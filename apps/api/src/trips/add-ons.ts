import { ConflictException, ForbiddenException, HttpException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { TripAddOn } from './trip-types'

/**
 * Add-ons (issue #14): the database's refusal of an add-on charge (add_on_fits, and the one-each index) in plain words,
 * or null for any other error, which the caller throws as it was.
 */
export function addOnRefusal(err: unknown, name: string, who: string): HttpException | null {
  const text = String(err)
  if (/add_on_full/.test(text))
    return new ConflictException(`${name} is full: every place was taken.`)
  if (/add_on_closed/.test(text))
    return new ConflictException(`The last day to add ${name} has passed.`)
  if (/add_on_gone/.test(text))
    return new ConflictException(`${name} isn’t offered any more. Open the page again.`)
  if (/add_on_not_yours/.test(text))
    return new ForbiddenException(`${name} can’t be added for ${who}.`)
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
    return new ConflictException(`${who} already has ${name}.`)
  return null
}

/**
 * Whether the add-ons a save sends change what's offered: a new add-on, or a new name, price, limit or last day.
 * Taking add-ons off or reordering them changes nothing a guest could pick, so a trip that lost the paid feature can
 * still do that.
 */
export function addOnsChanged(before: TripAddOn[], after: TripAddOn[]): boolean {
  const had = new Map(before.map((a) => [a.id, JSON.stringify(a)]))
  return after.some((a) => had.get(a.id) !== JSON.stringify(a))
}
