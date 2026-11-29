import type { PGlite } from '@electric-sql/pglite'
import { appRoleGrantsSql } from './app-role-grants'
import { dbTestsEnabled, insert, migratedDb } from './testing/tenant-db'

// Gifted guests by name (migration 20261129020000_gift_names, owner's decision 2026-11-29), on real Postgres as the
// restricted role: the trip page gets the names on open gifts only when the organizer shows names, and an accepted
// guest's floor plan gets each gift's name and, once claimed, its guest.
const suite = dbTestsEnabled ? describe : describe.skip

suite('gifted guests by name', () => {
  let db: PGlite

  afterAll(() => db.close())

  beforeAll(async () => {
    db = await migratedDb()
    await db.exec(`CREATE ROLE cc_app NOLOGIN;\n${appRoleGrantsSql('cc_app').join(';\n')};`)
    await insert(db, 'Trip', { id: 'T', slug: 't', published: true, showGuestNames: true })
    await insert(db, 'Trip', { id: 'H', slug: 'h', published: true })
    await insert(db, 'Guest', {
      id: 'G-in',
      tripId: 'T',
      email: 'in@example.com',
      status: 'approved',
      userId: 'g1',
    })
    const gift = (id: string, tripId: string, name: string, more: Record<string, string> = {}) =>
      insert(db, 'GuestInvite', {
        id,
        tripId,
        token: `token-${id}-0123456789`,
        name,
        giverName: 'Simone',
        createdByUserId: 'org',
        ...more,
      })
    await gift('I1', 'T', 'Marcus Thompson')
    await gift('I2', 'T', 'Claimed', { claimedAt: '2026-11-29T00:00:00Z', guestId: 'G-in' })
    await gift('I3', 'T', 'Cancelled', {
      cancelledAt: '2026-11-29T00:00:00Z',
      cancelledByUserId: 'org',
    })
    await gift('I4', 'H', 'Hidden')
    await insert(db, 'RoomPlan', {
      tripId: 'T',
      shared: JSON.stringify({ spots: [] }),
      sharedAt: '2026-11-29T00:00:00Z',
    })
  })

  /** Runs `sql` as signed-in person `user` on the restricted role; its rows, or the error message if refused. */
  async function as(user: string, sql: string) {
    await db.exec('BEGIN')
    try {
      await db.exec('SET LOCAL ROLE cc_app')
      await db.query(`SELECT set_config('app.user_id', $1, true)`, [user])
      const r = await db.query<Record<string, unknown>>(sql)
      await db.exec('COMMIT')
      return r.rows
    } catch (e) {
      await db.exec('ROLLBACK')
      return String((e as Error).message)
    }
  }

  it('gives the trip page the names on open gifts only, and none when names are off', async () => {
    expect(await as('anyone', `SELECT * FROM "public_gift_names"('T')`)).toEqual([
      { name: 'Marcus Thompson' },
    ])
    expect(await as('anyone', `SELECT * FROM "public_gift_names"('H')`)).toEqual([])
  })

  it('gives an accepted guest’s floor plan each gift not cancelled, with who claimed it', async () => {
    const rows = (await as('g1', `SELECT gifts FROM "guest_room_plan"('T')`)) as {
      gifts: unknown[]
    }[]
    expect(rows[0].gifts).toEqual(
      expect.arrayContaining([
        { id: 'I1', name: 'Marcus Thompson', guestId: null },
        { id: 'I2', name: 'Claimed', guestId: 'G-in' },
      ])
    )
    expect(rows[0].gifts).toHaveLength(2)
    expect(await as('stranger', `SELECT gifts FROM "guest_room_plan"('T')`)).toEqual([])
  })
})
