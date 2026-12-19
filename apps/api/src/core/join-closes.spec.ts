import type { PGlite } from '@electric-sql/pglite'
import { appRoleGrantsSql } from './app-role-grants'
import { dbTestsEnabled, insert, migratedDb } from './testing/tenant-db'

// Joining closes on the organizer's time (migration 20261219030000_join_closes, 20261219040000_join_closes_zone), on real Postgres as the restricted
// role: after it, someone joining goes on the waitlist, full or not; before it, or with none, nothing changes.
const suite = dbTestsEnabled ? describe : describe.skip

suite('joining closes', () => {
  let db: PGlite

  afterAll(() => db.close())

  beforeAll(async () => {
    db = await migratedDb()
    await db.exec(`CREATE ROLE cc_app NOLOGIN;\n${appRoleGrantsSql('cc_app').join(';\n')};`)
  })

  /** Joins trip `trip` as signed-in person `user`, and says whether they went on the waitlist. */
  async function join(trip: string, user: string): Promise<boolean> {
    await db.exec('BEGIN')
    try {
      await db.exec('SET LOCAL ROLE cc_app')
      await db.query(`SELECT set_config('app.user_id', $1, true)`, [user])
      const r = await db.query<{ w: boolean }>(
        `INSERT INTO "Guest" (id, "tripId", "firstName", "lastName", email, phone, "userId")
         VALUES ($1, $2, 'a', 'b', $3, 'p', $4) RETURNING "waitlistedAt" IS NOT NULL AS w`,
        [`G-${user}`, trip, `${user}@example.com`, user]
      )
      await db.exec('COMMIT')
      return r.rows[0].w
    } catch (e) {
      await db.exec('ROLLBACK')
      throw e
    }
  }

  const waitlisting = async (trip: string) =>
    (await db.query<{ w: boolean }>(`SELECT "public_trip_waitlisting"($1) AS w`, [trip])).rows[0].w

  it('waitlists newcomers once the closing time has passed on the trip’s clock, with spots left', async () => {
    await insert(db, 'Trip', {
      id: 'C',
      slug: 'c',
      published: true,
      maxGuests: 10,
      timeZone: 'Pacific/Kiritimati',
      joinClosesAt: '2026-01-01T00:00',
    })
    expect(await waitlisting('C')).toBe(true)
    expect(await join('C', 'a')).toBe(true)
  })

  it('takes people as usual before the closing time, and with none', async () => {
    await insert(db, 'Trip', {
      id: 'O',
      slug: 'o',
      published: true,
      maxGuests: 10,
      joinClosesAt: '2999-01-01T00:00',
    })
    await insert(db, 'Trip', { id: 'N', slug: 'n', published: true })
    expect(await join('O', 'b')).toBe(false)
    expect(await join('N', 'c')).toBe(false)
  })

  it('reopens when the organizer moves the time later, and keeps those already in', async () => {
    await db.query(`UPDATE "Trip" SET "joinClosesAt" = '2999-01-01T00:00' WHERE id = 'C'`)
    expect(await waitlisting('C')).toBe(false)
    expect(await join('C', 'd')).toBe(false)
    await db.query(`UPDATE "Trip" SET "joinClosesAt" = '2026-01-01T00:00' WHERE id = 'C'`)
    const g = await db.query<{ w: boolean }>(
      `SELECT "waitlistedAt" IS NOT NULL AS w FROM "Guest" WHERE id = 'G-d'`
    )
    expect(g.rows[0].w).toBe(false)
  })

  it('reads the closing time on the zone the organizer picked', async () => {
    // An hour ago in Kiritimati (UTC+14) is 23 hours from now in Honolulu (UTC-10), the trip's own zone.
    await insert(db, 'Trip', { id: 'Z', slug: 'z', published: true, timeZone: 'Pacific/Honolulu' })
    await db.query(
      `UPDATE "Trip" SET "joinClosesAt" = to_char(now() AT TIME ZONE 'Pacific/Kiritimati' - interval '1 hour',
         'YYYY-MM-DD"T"HH24:MI') WHERE id = 'Z'`
    )
    expect(await waitlisting('Z')).toBe(false)
    await db.query(`UPDATE "Trip" SET "joinClosesZone" = 'Pacific/Kiritimati' WHERE id = 'Z'`)
    expect(await waitlisting('Z')).toBe(true)
  })

  it('refuses a closing time that isn’t a date and time', async () => {
    await expect(
      db.query(`UPDATE "Trip" SET "joinClosesAt" = 'March 1' WHERE id = 'C'`)
    ).rejects.toThrow(/Trip_joinClosesAt_check/)
  })
})
