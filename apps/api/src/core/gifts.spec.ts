import type { PGlite } from '@electric-sql/pglite'
import { appRoleGrantsSql } from './app-role-grants'
import { dbTestsEnabled, insert, migratedDb } from './testing/tenant-db'

// Gift links (issue #124, migration 20261128020000_gifts), on real Postgres as the restricted role: a gift holds a
// spot, only the trip's members give and cancel one, and the guest who signed through it claims it once, accepted with
// their price covered in the giver's name.
const suite = dbTestsEnabled ? describe : describe.skip

suite('gift links', () => {
  let db: PGlite

  afterAll(() => db.close())

  beforeAll(async () => {
    db = await migratedDb()
    await db.exec(`CREATE ROLE cc_app NOLOGIN;\n${appRoleGrantsSql('cc_app').join(';\n')};`)
    await insert(db, 'Trip', {
      id: 'T',
      slug: 't',
      published: true,
      maxGuests: 2,
      joinMode: 'accept_first',
      costPerPersonCents: 160000,
    })
    await insert(db, 'Trip', { id: 'U', slug: 'u', published: true, costPerPersonCents: 1000 })
    await insert(db, 'TripMember', { tripId: 'T', userId: 'org', role: 'owner' })
    await insert(db, 'Guest', {
      id: 'G-in',
      tripId: 'T',
      email: 'in@example.com',
      status: 'approved',
    })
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

  const give = (user: string, id: string, trip = 'T', by = user) =>
    as(
      user,
      `INSERT INTO "GuestInvite" (id, "tripId", token, name, "giverName", "createdByUserId")
       VALUES ($1, $2, $3, 'Marcus', 'Simone', $4) RETURNING id`,
      [id, trip, `token-${id}-0123456789`, by]
    )

  it('lets only the trip’s members give one, as themselves', async () => {
    expect(await give('org', 'I1')).toEqual([{ id: 'I1' }])
    expect(await give('stranger', 'I2')).toMatch(/row-level security/)
    expect(await give('org', 'I3', 'T', 'someone-else')).toMatch(/row-level security/)
    expect(await give('org', 'I4', 'U')).toMatch(/row-level security/)
  })

  it('holds a spot: the trip page counts it, and the next newcomer goes on the waitlist', async () => {
    // One accepted guest and one gift: both spots taken.
    const spots = await as('anyone', `SELECT "public_spots_taken"('T') AS n`)
    expect(spots).toEqual([{ n: 2 }])
    const joined = await as(
      'g1',
      `INSERT INTO "Guest" (id, "tripId", "firstName", "lastName", email, phone, "userId")
       VALUES ('G-1', 'T', 'a', 'b', 'g1@example.com', 'p', 'g1') RETURNING "waitlistedAt" IS NOT NULL AS w`
    )
    expect(joined).toEqual([{ w: true }])
  })

  it('opens by its secret alone, and says nothing more than the gift', async () => {
    const rows = await as('anyone', `SELECT * FROM "gift_by_token"('token-I1-0123456789')`)
    expect(rows).toEqual([
      expect.objectContaining({ id: 'I1', tripId: 'T', name: 'Marcus', giverName: 'Simone' }),
    ])
    expect(await as('anyone', `SELECT * FROM "gift_by_token"('nope')`)).toEqual([])
    // Nobody reads the table itself without being on the trip.
    expect(await as('g1', `SELECT id FROM "GuestInvite"`)).toEqual([])
  })

  it('is claimed once, by the guest who signed through it: accepted, off the waitlist, price covered', async () => {
    await insert(db, 'AgreementSignature', { tripId: 'T', guestId: 'G-1', priceCents: 160000 })
    // Someone else's guest row can't claim it.
    expect(await as('g2', `SELECT "claim_gift"('token-I1-0123456789', 'G-1') AS ok`)).toMatch(
      /not_your_gift/
    )
    expect(await as('g1', `SELECT "claim_gift"('token-I1-0123456789', 'G-1') AS ok`)).toEqual([
      { ok: true },
    ])
    const g = await db.query(`SELECT status, "waitlistedAt" FROM "Guest" WHERE id = 'G-1'`)
    expect(g.rows).toEqual([{ status: 'approved', waitlistedAt: null }])
    const a = await db.query(
      `SELECT kind, "amountCents", reason, "createdByUserId" FROM "BalanceAdjustment" WHERE "guestId" = 'G-1'`
    )
    expect(a.rows).toEqual([
      { kind: 'gift', amountCents: 160000, reason: 'Gift from Simone', createdByUserId: 'org' },
    ])
    // Used: a second try finds nothing to claim, and the spot it held is now the guest's.
    expect(await as('g1', `SELECT "claim_gift"('token-I1-0123456789', 'G-1') AS ok`)).toEqual([
      { ok: false },
    ])
    expect(await as('anyone', `SELECT "public_spots_taken"('T') AS n`)).toEqual([{ n: 2 }])
    // Nothing left to pay, so the guest can't report a payment toward the gifted price.
    expect(
      await as(
        'g1',
        `INSERT INTO "Payment" (id, "tripId", "guestId", "guestPaymentAmount", method, "methodKind", "sentOn")
         VALUES ('P-1', 'T', 'G-1', 100, 'Zelle', 'zelle', '2026-11-28')`
      )
    ).toMatch(/more_than_left/)
  })

  it('is cancelled only by a member, only before it’s claimed, and then holds no spot', async () => {
    expect(await give('org', 'I5')).toEqual([{ id: 'I5' }])
    const cancel = (user: string, id: string) =>
      as(
        user,
        `UPDATE "GuestInvite" SET "cancelledAt" = now(), "cancelledByUserId" = $2 WHERE id = $1 RETURNING id`,
        [id, user]
      )
    expect(await cancel('org', 'I1')).toMatch(/only be cancelled before it is claimed/)
    expect(await cancel('stranger', 'I5')).toEqual([])
    expect(
      await as('org', `UPDATE "GuestInvite" SET name = 'Someone' WHERE id = 'I5' RETURNING id`)
    ).toMatch(/only be cancelled/)
    expect(await as('anyone', `SELECT "open_gift_spots"('T') AS n`)).toMatch(/permission denied/)
    expect(await cancel('org', 'I5')).toEqual([{ id: 'I5' }])
    expect(await as('g1', `SELECT "claim_gift"('token-I5-0123456789', 'G-1') AS ok`)).toEqual([
      { ok: false },
    ])
    expect(await as('anyone', `SELECT "public_spots_taken"('T') AS n`)).toEqual([{ n: 2 }])
  })
})
