import type { PGlite } from '@electric-sql/pglite'
import { appRoleGrantsSql } from './app-role-grants'
import { dbTestsEnabled, insert, migratedDb } from './testing/tenant-db'

// Notes for a gifted guest (migrations 20261206010000_gift_notes and 20261210010000_organizer_gift_notes), on real
// Postgres as the restricted role: accepted guests and the trip's owners and organizers write them, the person a gift
// is for reads but doesn't write theirs, a pending guest and a stranger see none, authors remove their own and owners
// any, and the gift link shows them.
const suite = dbTestsEnabled ? describe : describe.skip

suite('notes for a gifted guest', () => {
  let db: PGlite

  afterAll(() => db.close())

  beforeAll(async () => {
    db = await migratedDb()
    await db.exec(`CREATE ROLE cc_app NOLOGIN;\n${appRoleGrantsSql('cc_app').join(';\n')};`)
    await insert(db, 'Trip', { id: 'T', slug: 't', published: true })
    await insert(db, 'TripMember', { tripId: 'T', userId: 'own', role: 'owner' })
    await insert(db, 'TripMember', { tripId: 'T', userId: 'org', role: 'organizer' })
    const guest = (id: string, userId: string, status: string) =>
      insert(db, 'Guest', { id, tripId: 'T', email: `${id}@example.com`, status, userId })
    await guest('G-a', 'ann', 'approved')
    await guest('G-b', 'bo', 'approved')
    await guest('G-p', 'pat', 'interested')
    await guest('G-gift', 'gif', 'approved')
    const gift = (id: string, more: Record<string, unknown> = {}) =>
      insert(db, 'GuestInvite', {
        id,
        tripId: 'T',
        token: `token-${id}-0123456789`,
        name: 'Taylor',
        giverName: 'Dana',
        createdByUserId: 'own',
        ...more,
      })
    await gift('I-open')
    await gift('I-claimed', { claimedAt: '2026-12-01T00:00:00Z', guestId: 'G-gift' })
    await gift('I-off', { notesOn: false })
  })

  /** Runs `sql` as signed-in person `user` on the restricted role; its rows, or the error message if refused. */
  async function as(user: string, sql: string) {
    await db.exec('BEGIN')
    try {
      await db.exec('SET LOCAL ROLE cc_app')
      const trips = await db.query<{ t: string[] }>(`SELECT "trips_of_user"($1) AS t`, [user])
      await db.query(
        `SELECT set_config('app.user_id', $1, true), set_config('app.trip_ids', $2, true)`,
        [user, trips.rows[0].t.join(',')]
      )
      const r = await db.query<Record<string, unknown>>(sql)
      await db.exec('COMMIT')
      return r.rows
    } catch (e) {
      await db.exec('ROLLBACK')
      return String((e as Error).message)
    }
  }

  const write = (user: string, id: string, guestId: string, inviteId: string) =>
    as(
      user,
      `INSERT INTO "GiftNote" ("id", "tripId", "inviteId", "guestId", "authorUserId", "authorName", "body")
       VALUES ('${id}', 'T', '${inviteId}', '${guestId}', '${user}', 'Someone', 'Happy birthday!') RETURNING "id"`
    )

  it('lets an accepted guest leave a note, as themselves, on a gift that takes notes', async () => {
    expect(await write('ann', 'N1', 'G-a', 'I-open')).toEqual([{ id: 'N1' }])
    expect(await write('bo', 'N2', 'G-b', 'I-claimed')).toEqual([{ id: 'N2' }])
    expect(await write('ann', 'N3', 'G-a', 'I-claimed')).toEqual([{ id: 'N3' }])
  })

  it('refuses a pending guest, someone else’s row, a gift with notes off, and the gift’s own guest', async () => {
    expect(await write('pat', 'X1', 'G-p', 'I-open')).toMatch(/row-level security/)
    expect(await write('ann', 'X2', 'G-b', 'I-open')).toMatch(/row-level security/)
    expect(await write('ann', 'X3', 'G-a', 'I-off')).toMatch(/row-level security/)
    expect(await write('gif', 'X4', 'G-gift', 'I-claimed')).toMatch(/row-level security/)
  })

  const writeAsMember = (user: string, id: string, inviteId: string) =>
    as(
      user,
      `INSERT INTO "GiftNote" ("id", "tripId", "inviteId", "authorUserId", "authorName", "body")
       VALUES ('${id}', 'T', '${inviteId}', '${user}', 'Someone', 'Happy birthday!') RETURNING "id"`
    )

  it('lets the trip’s owners and organizers leave a note as themselves, going or not', async () => {
    expect(await writeAsMember('org', 'M1', 'I-claimed')).toEqual([{ id: 'M1' }])
    expect(await writeAsMember('own', 'M2', 'I-open')).toEqual([{ id: 'M2' }])
  })

  it('refuses a note with no guest row from anyone not running the trip, or on a gift with notes off', async () => {
    expect(await writeAsMember('ann', 'Y1', 'I-open')).toMatch(/row-level security/)
    expect(await writeAsMember('stranger', 'Y2', 'I-open')).toMatch(/row-level security/)
    expect(await writeAsMember('org', 'Y3', 'I-off')).toMatch(/row-level security/)
    expect(await writeAsMember('gif', 'Y4', 'I-claimed')).toMatch(/row-level security/)
    expect(
      await as(
        'org',
        `INSERT INTO "GiftNote" ("tripId", "inviteId", "authorUserId", "authorName", "body")
         VALUES ('T', 'I-open', 'own', 'Someone', 'Hi') RETURNING "id"`
      )
    ).toMatch(/row-level security/)
  })

  it('lets an organizer remove their own note', async () => {
    expect(await as('org', `DELETE FROM "GiftNote" WHERE "id" = 'M1' RETURNING "id"`)).toEqual([
      { id: 'M1' },
    ])
  })

  it('shows the notes to accepted guests and the trip’s members, and to nobody else', async () => {
    const ids = async (user: string) =>
      ((await as(user, `SELECT "id" FROM "GiftNote" ORDER BY "id"`)) as { id: string }[]).map(
        (r) => r.id
      )
    expect(await ids('ann')).toEqual(['M2', 'N1', 'N2', 'N3'])
    expect(await ids('gif')).toEqual(['M2', 'N1', 'N2', 'N3'])
    expect(await ids('org')).toEqual(['M2', 'N1', 'N2', 'N3'])
    expect(await ids('pat')).toEqual([])
    expect(await ids('stranger')).toEqual([])
  })

  it('lists the gifts that take notes for accepted guests and members only', async () => {
    const gifts = async (user: string) =>
      ((await as(user, `SELECT "id" FROM "trip_gift_notes_gifts"('T')`)) as { id: string }[]).map(
        (r) => r.id
      )
    expect(await gifts('ann')).toEqual(['I-open', 'I-claimed'])
    expect(await gifts('org')).toEqual(['I-open', 'I-claimed'])
    expect(await gifts('pat')).toEqual([])
    expect(await gifts('stranger')).toEqual([])
  })

  it('shows the notes on the gift link, by its secret', async () => {
    const rows = (await as(
      '',
      `SELECT "body" FROM "gift_notes_by_token"('token-I-open-0123456789')`
    )) as unknown[]
    expect(rows).toEqual([{ body: 'Happy birthday!' }, { body: 'Happy birthday!' }])
  })

  it('hands the person a gift was for their own claimed gift, and nobody else', async () => {
    const mine = async (user: string) =>
      ((await as(user, `SELECT "id", "note" FROM "my_gift"('T')`)) as { id: string }[]).map(
        (r) => r.id
      )
    expect(await mine('gif')).toEqual(['I-claimed'])
    expect(await mine('ann')).toEqual([])
    expect(await mine('own')).toEqual([])
    expect(await mine('stranger')).toEqual([])
  })

  it('lets authors remove their own notes and owners any, and nobody else', async () => {
    const del = (user: string, id: string) =>
      as(user, `DELETE FROM "GiftNote" WHERE "id" = '${id}' RETURNING "id"`)
    expect(await del('bo', 'N1')).toEqual([])
    expect(await del('org', 'N1')).toEqual([])
    expect(await del('ann', 'N1')).toEqual([{ id: 'N1' }])
    expect(await del('own', 'N2')).toEqual([{ id: 'N2' }])
  })

  it('writes each note written and deleted to the trip log, with who did it and its words', async () => {
    const log = async () =>
      (
        await db.query<{ actor: string; details: Record<string, unknown> }>(
          `SELECT "actorUserId" AS actor, "details" FROM "TripLog"
            WHERE "tripId" = 'T' AND "details"->>'what' = 'gift_note' ORDER BY "at", "id"`
        )
      ).rows.map(
        (r) => `${r.actor} ${r.details.action} ${r.details.own ? 'own' : 'other'} ${r.details.text}`
      )
    const lines = await log()
    expect(lines.filter((l) => l.includes('wrote'))).toHaveLength(5)
    expect(lines.filter((l) => l.includes('deleted'))).toEqual([
      'org deleted own Happy birthday!',
      'ann deleted own Happy birthday!',
      'own deleted other Happy birthday!',
    ])
    const [row] = (
      await db.query<{ details: Record<string, unknown> }>(
        `SELECT "details" FROM "TripLog" WHERE "actorUserId" = 'own' AND "details"->>'action' = 'deleted'`
      )
    ).rows
    expect(row.details).toEqual({
      what: 'gift_note',
      action: 'deleted',
      author: 'Someone',
      own: false,
      for: 'Taylor',
      text: 'Happy birthday!',
    })
    // A note that goes with its gift (or trip, or guest) gets no line of its own.
    await db.query(`DELETE FROM "GuestInvite" WHERE "id" = 'I-claimed'`)
    await insert(db, 'GiftNote', {
      id: 'N9',
      tripId: 'T',
      inviteId: 'I-open',
      guestId: 'G-b',
      authorUserId: 'bo',
      authorName: 'Bo',
      body: 'See you there',
    })
    await db.query(`DELETE FROM "Guest" WHERE "id" = 'G-b'`)
    expect((await log()).filter((l) => l.includes('deleted'))).toHaveLength(3)
  })
})
