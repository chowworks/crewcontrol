import type { PGlite } from '@electric-sql/pglite'
import { appRoleGrantsSql } from './app-role-grants'
import { dbTestsEnabled, insert, migratedDb } from './testing/tenant-db'

// Trips that don't collect payments (issue #153, migration 20261208010000_trips_without_payments), on real Postgres as
// the restricted role: guests join without an agreement, the first to join get in while spots are left, and a trip
// that collects nothing can't have guests pay first.
const suite = dbTestsEnabled ? describe : describe.skip

suite('trips that don’t collect payments', () => {
  let db: PGlite

  afterAll(() => db.close())

  beforeAll(async () => {
    db = await migratedDb()
    await db.exec(`CREATE ROLE cc_app NOLOGIN;\n${appRoleGrantsSql('cc_app').join(';\n')};`)
    // A trip with one spot, first to join gets in, nothing collected.
    await insert(db, 'Trip', {
      id: 'N',
      slug: 'n',
      published: true,
      maxGuests: 1,
      joinMode: 'first_come',
      collectsPayments: false,
    })
    // The same, but the organizer accepts each guest.
    await insert(db, 'Trip', {
      id: 'A',
      slug: 'a',
      published: true,
      joinMode: 'accept_first',
      collectsPayments: false,
    })
    // A trip that collects payments, first come, first served.
    await insert(db, 'Trip', { id: 'P', slug: 'p', published: true, joinMode: 'first_come' })
    await insert(db, 'TripMember', { tripId: 'N', userId: 'org', role: 'owner' })
  })

  /** Runs `sql` as signed-in person `user` on the restricted role; its rows, or the error message if refused. */
  async function as(user: string, sql: string, params: unknown[] = []) {
    await db.exec('BEGIN')
    try {
      await db.exec('SET LOCAL ROLE cc_app')
      const trips = await db.query<{ t: string[] }>(`SELECT "trips_of_user"($1) AS t`, [user])
      await db.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.trip_ids', $2, true)`,
        [user, trips.rows[0].t.join(',')]
      )
      const r = await db.query<Record<string, unknown>>(sql, params)
      await db.exec('COMMIT')
      return r.rows
    } catch (e) {
      await db.exec('ROLLBACK')
      return String((e as Error).message)
    }
  }

  const join = (user: string, id: string, trip: string) =>
    as(
      user,
      `INSERT INTO "Guest" (id, "tripId", "firstName", "lastName", email, phone, "userId")
       VALUES ($1, $2, 'a', 'b', $3, 'p', $4) RETURNING id`,
      [id, trip, `${user}@example.com`, user]
    )
  const accept = (user: string, id: string) => as(user, `SELECT "accept_on_join"($1) AS ok`, [id])
  const guest = async (id: string) =>
    (
      await db.query<{ status: string; waitlisted: boolean }>(
        `SELECT status, "waitlistedAt" IS NOT NULL AS waitlisted FROM "Guest" WHERE id = $1`,
        [id]
      )
    ).rows[0]

  it('accepts the first to join at once, with no agreement', async () => {
    expect(await join('g1', 'G1', 'N')).toEqual([{ id: 'G1' }])
    expect(await accept('g1', 'G1')).toEqual([{ ok: true }])
    expect(await guest('G1')).toEqual({ status: 'approved', waitlisted: false })
  })

  it('puts the next one on the waitlist once the spots are taken', async () => {
    await join('g2', 'G2', 'N')
    expect(await accept('g2', 'G2')).toEqual([{ ok: false }])
    expect(await guest('G2')).toEqual({ status: 'interested', waitlisted: true })
  })

  it('accepts nobody by itself where the organizer accepts each guest, or the trip collects payments', async () => {
    await join('g3', 'G3', 'A')
    expect(await accept('g3', 'G3')).toEqual([{ ok: false }])
    expect(await guest('G3')).toEqual({ status: 'interested', waitlisted: false })
    await join('g4', 'G4', 'P')
    expect(await accept('g4', 'G4')).toEqual([{ ok: false }])
    expect(await guest('G4')).toMatchObject({ status: 'interested' })
  })

  it('lets nobody accept someone else’s place', async () => {
    await db.query(`UPDATE "Guest" SET status = 'declined' WHERE id = 'G1'`)
    await db.query(`UPDATE "Guest" SET "waitlistedAt" = NULL WHERE id = 'G2'`)
    expect(await accept('g1', 'G2')).toMatch(/not_your_guest/)
    expect(await guest('G2')).toMatchObject({ status: 'interested' })
  })

  it('never lets a trip that collects nothing have guests pay first', async () => {
    await expect(
      db.query(`UPDATE "Trip" SET "joinMode" = 'pay_first' WHERE id = 'A'`)
    ).rejects.toThrow(/Trip_collects_payments_join_mode_check/)
  })
})
