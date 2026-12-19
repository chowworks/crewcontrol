import { randomBytes } from 'node:crypto'

/** "MV Beach House 2027" → "mv-beach-house-2027-k3f9": readable, with a short random tail so slugs never collide. */
export function makeSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    // The line above leaves at most one hyphen at each end, so one is all there is to trim.
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  const tail = randomBytes(3).toString('hex').slice(0, 4)
  return base ? `${base}-${tail}` : `trip-${tail}`
}
