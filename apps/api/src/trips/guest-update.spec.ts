import { BadRequestException, ConflictException } from '@nestjs/common'
import type { ClerkService } from '../auth/clerk.service'
import type { EmailsService } from '../messaging/emails.service'
import type { PrismaService } from '../prisma/prisma.service'
import { TripsService } from './trips.service'

// Trip Control's rules for a guest's spot and their payments, on a stand-in database: accepting needs a signature
// (and on the pay-first trips a confirmed payment), first come, first served trips accept once confirmed payments pay
// the spot while spots are left, and turning down a paid guest needs the refund ticked.
const caller = { userId: 'u1', isAdmin: false }
const at = new Date('2026-10-20T15:00:00Z')
// The agreement's price is 1000 in two installments: the first, which pays the spot, is 500.
const FIRST = 500

type PaymentRow = {
  id: string
  tripId: string
  guestId: string
  guestPaymentAmount: number
  receivedPaymentAmount: number | null
  method: string
  methodKind: string
  sentOn: string
  note: string
  status: string
  loggedBy: string
  reportedAt: Date
  decidedAt: Date | null
  decidedByUserId: string | null
  refundedAt?: Date | null
  transferId?: string | null
  decisionNote: string
  notifyGuestAt?: Date | null
}

function payment(id: string, status = 'confirmed', amount = FIRST): PaymentRow {
  return {
    id,
    tripId: 't1',
    guestId: '',
    guestPaymentAmount: amount,
    receivedPaymentAmount: status === 'reported' ? null : amount,
    method: 'Zelle · 555',
    methodKind: 'zelle',
    sentOn: '2026-10-20',
    note: '',
    status,
    loggedBy: 'guest',
    reportedAt: at,
    decidedAt: status === 'reported' ? null : at,
    decidedByUserId: null,
    decisionNote: '',
    notifyGuestAt: null,
  }
}

function guest(id: string, extra: Record<string, unknown> = {}) {
  const row = {
    id,
    tripId: 't1',
    userId: null,
    firstName: id,
    lastName: 'X',
    email: `${id}@example.com`,
    phone: '555',
    status: 'interested',
    createdAt: at,
    spotPaidAt: null as Date | null,
    refundSentAt: null as Date | null,
    droppedOutAt: null as Date | null,
    dropOutRefundCents: null as number | null,
    waitlistedAt: null as Date | null,
    offeredAt: null as Date | null,
    roomId: null,
    roomNote: '',
    payments: [] as PaymentRow[],
    agreement: {
      signedAt: at,
      priceCents: 1000,
      installmentCount: 2,
      startDate: 's',
      endDate: 'e',
      refundTerms: 'r',
    } as Record<string, unknown> | null,
    ...extra,
  }
  for (const p of row.payments) p.guestId = id
  return row
}

/** A guest whose confirmed payment paid their spot at `when`. */
const paidGuest = (id: string, extra: Record<string, unknown> = {}, when = at) =>
  guest(id, { payments: [payment(`p-${id}`)], spotPaidAt: when, ...extra })

function setup(
  trip: Record<string, unknown>,
  guests: ReturnType<typeof guest>[],
  gifts: { guestId: string | null; claimedAt: Date | null }[] = []
) {
  const writes: Record<string, unknown>[] = []
  const logged: Record<string, unknown>[] = []
  const row = {
    id: 't1',
    slug: 't1',
    name: 'Trip',
    destination: 'D',
    startDate: '2027-01-01',
    endDate: '2027-01-02',
    organizerName: 'Sam',
    description: '',
    costPerPersonCents: 1000,
    installmentCount: 2,
    galleryTitle: 'Photos',
    showGuestNames: false,
    paymentMethods: [],
    paymentInstructions: '',
    published: true,
    isSample: false,
    maxGuests: null,
    joinMode: 'pay_first',
    collectsPayments: true,
    photos: [],
    highlights: [],
    keyDates: [],
    createdAt: at,
    updatedAt: at,
    rooms: [],
    ...trip,
    guests,
  }
  // What the database's payment_logged trigger does: the spot is paid once confirmed payments cover the first one.
  const recount = (g: ReturnType<typeof guest>) => {
    const total = g.payments
      .filter((p) => p.status === 'confirmed')
      .reduce((n, p) => n + (p.receivedPaymentAmount ?? 0), 0)
    if (total >= FIRST && !g.spotPaidAt) g.spotPaidAt = new Date()
    if (total < FIRST) g.spotPaidAt = null
  }
  const owner = (paymentId: string) =>
    guests.find((g) => g.payments.some((p) => p.id === paymentId))!
  const prisma = {
    trip: { findFirst: async () => row },
    room: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        (row.rooms as { id: string }[]).find((r) => r.id === where.id) ?? null,
    },
    tripMember: { findFirst: async () => ({ userId: 'owner' }) },
    systemSettings: { findUnique: async () => ({ waitlistBufferPercent: 10 }) },
    guest: {
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        writes.push(data)
        Object.assign(
          guests.find((g) => g.id === where.id)!,
          data
        )
        return {}
      },
      // An organizer going on their own trip (issue #53).
      create: async ({ data }: { data: Record<string, unknown> }) => {
        writes.push(data)
        guests.push({ ...guest('new', { agreement: null }), ...data } as ReturnType<typeof guest>)
        return {}
      },
      deleteMany: async ({ where }: { where: { id: string; tripId: string } }) => {
        const i = guests.findIndex((g) => g.id === where.id && g.tripId === where.tripId)
        if (i >= 0) guests.splice(i, 1)
        return { count: i >= 0 ? 1 : 0 }
      },
      delete: async ({ where }: { where: { id: string } }) => {
        guests.splice(
          guests.findIndex((g) => g.id === where.id),
          1
        )
        return {}
      },
    },
    payment: {
      update: async ({ where, data }: { where: { id: string }; data: Partial<PaymentRow> }) => {
        const g = owner(where.id)
        Object.assign(
          g.payments.find((p) => p.id === where.id)!,
          data
        )
        recount(g)
        return {}
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { guestId: string; status: string; refundedAt?: Date }
        data: Partial<PaymentRow>
      }) => {
        const g = guests.find((x) => x.id === where.guestId)!
        for (const p of g.payments)
          if (
            p.status === where.status &&
            (!where.refundedAt || p.refundedAt?.getTime() === where.refundedAt.getTime())
          )
            Object.assign(p, data)
        recount(g)
        return {}
      },
      create: async ({ data }: { data: Partial<PaymentRow> }) => {
        const g = guests.find((x) => x.id === data.guestId)!
        g.payments.push({ ...payment(`p${g.payments.length}`), ...data } as PaymentRow)
        recount(g)
        return {}
      },
    },
    // Gifts claimed on the trip (issue #124): which guest claimed each.
    guestInvite: {
      updateMany: async ({
        where,
        data,
      }: {
        where: { tripId: string; guestId: string }
        data: Record<string, unknown>
      }) => {
        const hit = gifts.filter((x) => x.guestId === where.guestId)
        for (const x of hit) Object.assign(x, data)
        return { count: hit.length }
      },
    },
    // Trip log lines (recordChange, with row-level security off as in these tests).
    tripLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        logged.push(data)
        return {}
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
  }
  const emails = { sendToGuest: jest.fn() }
  const service = new TripsService(
    prisma as unknown as PrismaService,
    { contact: async () => ({ name: 'Sam', email: 'sam@example.com' }) } as unknown as ClerkService,
    emails as unknown as EmailsService
  )
  return { service, writes, guests, emails, logged }
}

describe('a guest’s spot in Trip Control', () => {
  it('accepts only a guest who signed and has a payment that arrived', async () => {
    const { service, writes } = setup({}, [
      guest('unsigned', { agreement: null, payments: [payment('p1')] }),
      guest('unpaid', { payments: [payment('p2', 'reported')] }),
      paidGuest('ready'),
    ])
    await expect(
      service.updateGuest('t1', 'unsigned', { status: 'approved' }, caller)
    ).rejects.toThrow(BadRequestException)
    await expect(
      service.updateGuest('t1', 'unpaid', { status: 'approved' }, caller)
    ).rejects.toThrow(/Confirm a payment from unpaid first/)
    await service.updateGuest('t1', 'ready', { status: 'approved' }, caller)
    expect(writes).toEqual([expect.objectContaining({ status: 'approved' })])
  })

  it('accepts a guest whose payments arrived short of the first one: accepting holds the spot', async () => {
    const { service, writes } = setup({}, [
      guest('short', { payments: [payment('p1', 'confirmed', 200)] }),
    ])
    await service.updateGuest('t1', 'short', { status: 'approved' }, caller)
    expect(writes[0]).toMatchObject({ status: 'approved' })
  })

  it('on an accept-first trip, accepts a guest who signed before they pay', async () => {
    const { service, writes } = setup({ joinMode: 'accept_first' }, [
      guest('unsigned', { agreement: null }),
      guest('signed'),
    ])
    await expect(
      service.updateGuest('t1', 'unsigned', { status: 'approved' }, caller)
    ).rejects.toThrow(/hasn’t signed/)
    await service.updateGuest('t1', 'signed', { status: 'approved' }, caller)
    expect(writes).toEqual([expect.objectContaining({ status: 'approved' })])
  })

  it('on an accept-first trip, emails the guest how to pay once, as they are accepted', async () => {
    const { service, emails } = setup({ joinMode: 'accept_first' }, [guest('signed')])
    await service.updateGuest('t1', 'signed', { status: 'approved' }, caller)
    expect(emails.sendToGuest).toHaveBeenCalledTimes(1)
    const [kind, view, facts] = emails.sendToGuest.mock.calls[0]
    expect(kind).toBe('accepted')
    expect(view.me).toMatchObject({ id: 'signed', status: 'approved' })
    expect(facts).toMatchObject({ email: 'signed@example.com', replyTo: 'sam@example.com' })
    // Saving an accepted guest again (a room change) sends nothing more.
    await service.updateGuest('t1', 'signed', { status: 'approved' }, caller)
    expect(emails.sendToGuest).toHaveBeenCalledTimes(1)
  })

  it('on a pay-first trip, emails the guest once that they are accepted (issue #46)', async () => {
    const { service, emails } = setup({}, [paidGuest('ready')])
    await service.updateGuest('t1', 'ready', { status: 'approved' }, caller)
    expect(emails.sendToGuest).toHaveBeenCalledTimes(1)
    const [kind, view] = emails.sendToGuest.mock.calls[0]
    expect(kind).toBe('accepted')
    expect(view.trip.joinMode).toBe('pay_first')
    await service.updateGuest('t1', 'ready', { status: 'approved' }, caller)
    expect(emails.sendToGuest).toHaveBeenCalledTimes(1)
  })

  it('on an accept-first trip, lets the organizer undo an accepted guest’s payment', async () => {
    const { service, guests } = setup({ joinMode: 'accept_first' }, [
      paidGuest('in', { status: 'approved' }),
    ])
    await service.decidePayment('t1', 'p-in', { status: 'reported' }, caller)
    expect(guests[0].payments[0]).toMatchObject({ status: 'reported', receivedPaymentAmount: null })
    expect(guests[0].spotPaidAt).toBeNull()
  })

  it('keeps the spot limit', async () => {
    const { service } = setup({ maxGuests: 1 }, [
      paidGuest('in', { status: 'approved' }),
      paidGuest('next'),
    ])
    await expect(service.updateGuest('t1', 'next', { status: 'approved' }, caller)).rejects.toThrow(
      ConflictException
    )
  })

  it('emails the guest a minute after "not received", with why, and Undo in that minute calls it off', async () => {
    const { service, guests } = setup({}, [
      guest('a', { payments: [payment('pa', 'reported', 300)] }),
    ])
    const before = Date.now()
    await service.decidePayment(
      't1',
      'pa',
      { status: 'not_received', note: 'Nothing came through' },
      caller
    )
    const p = guests[0].payments[0]
    expect(p).toMatchObject({ status: 'not_received', decisionNote: 'Nothing came through' })
    expect(p.notifyGuestAt!.getTime()).toBeGreaterThanOrEqual(before + 60_000)
    await service.decidePayment('t1', 'pa', { status: 'reported' }, caller)
    expect(guests[0].payments[0]).toMatchObject({ decisionNote: '', notifyGuestAt: null })
  })

  it('corrects why a payment did not arrive without emailing again', async () => {
    const { service, guests } = setup({}, [
      guest('a', { payments: [{ ...payment('pa', 'not_received', 300), decisionNote: 'Old' }] }),
    ])
    await service.decidePayment('t1', 'pa', { status: 'not_received', note: 'New' }, caller)
    expect(guests[0].payments[0]).toMatchObject({ decisionNote: 'New', notifyGuestAt: null })
  })

  it('emails nobody when a payment the organizer logged is removed', async () => {
    const { service, guests } = setup({}, [
      guest('a', { payments: [{ ...payment('pa', 'confirmed', 300), loggedBy: 'organizer' }] }),
    ])
    await service.decidePayment('t1', 'pa', { status: 'not_received' }, caller)
    expect(guests[0].payments[0]).toMatchObject({ status: 'not_received', notifyGuestAt: null })
  })

  it('confirms what the guest said they sent unless the organizer says otherwise', async () => {
    const { service, guests } = setup({}, [
      guest('a', { payments: [payment('pa', 'reported', 300)] }),
      guest('b', { payments: [payment('pb', 'reported', 500)] }),
    ])
    await service.decidePayment('t1', 'pa', { status: 'confirmed' }, caller)
    await service.decidePayment(
      't1',
      'pb',
      { status: 'confirmed', receivedPaymentAmount: 450 },
      caller
    )
    expect(guests[0].payments[0]).toMatchObject({ status: 'confirmed', receivedPaymentAmount: 300 })
    expect(guests[1].payments[0]).toMatchObject({ status: 'confirmed', receivedPaymentAmount: 450 })
  })

  it('accepts on the payment that pays the spot on a first come, first served trip, while spots are left', async () => {
    const { service, writes } = setup({ joinMode: 'first_come', maxGuests: 1 }, [
      guest('first', { payments: [payment('p1', 'reported')] }),
      guest('second'),
    ])
    await service.decidePayment('t1', 'p1', { status: 'confirmed' }, caller)
    expect(writes).toEqual([{ status: 'approved' }])
  })

  it('emails a first come guest that they are accepted when their payment takes a spot, and not when none is left', async () => {
    const { service, emails } = setup({ joinMode: 'first_come', maxGuests: 1 }, [
      guest('first', { payments: [payment('p1', 'reported')] }),
      guest('second', { payments: [payment('p2', 'reported')] }),
    ])
    await service.decidePayment('t1', 'p1', { status: 'confirmed' }, caller)
    await service.decidePayment('t1', 'p2', { status: 'confirmed' }, caller)
    expect(emails.sendToGuest.mock.calls.map(([kind, view]) => [kind, view.me.id])).toEqual([
      ['accepted', 'first'],
    ])
  })

  it('gives no first come spot for a payment short of the first one', async () => {
    const { service, writes } = setup({ joinMode: 'first_come' }, [
      guest('short', { payments: [payment('p1', 'reported', 200)] }),
    ])
    await service.decidePayment('t1', 'p1', { status: 'confirmed' }, caller)
    expect(writes).toEqual([])
  })

  it('confirms a payment on a full first come, first served trip without giving a spot', async () => {
    const { service, writes, guests } = setup({ joinMode: 'first_come', maxGuests: 1 }, [
      paidGuest('first', { status: 'approved' }),
      guest('second', { payments: [payment('p2', 'reported')] }),
    ])
    await service.decidePayment('t1', 'p2', { status: 'confirmed' }, caller)
    expect(writes).toEqual([])
    expect(guests[1].spotPaidAt).toEqual(expect.any(Date))
  })

  it('logs a payment handed over in person as confirmed', async () => {
    const { service, guests } = setup({}, [guest('cash')])
    await service.logPayment(
      't1',
      'cash',
      { receivedPaymentAmount: 500, method: 'Cash', sentOn: '2026-10-20', note: '' },
      caller
    )
    expect(guests[0].payments[0]).toMatchObject({
      status: 'confirmed',
      loggedBy: 'organizer',
      receivedPaymentAmount: 500,
    })
  })

  it('confirms the payment the guest already reported instead of logging a second one', async () => {
    const { service, guests } = setup({}, [
      guest('twice', { payments: [payment('p1', 'reported', 500)] }),
    ])
    await service.logPayment(
      't1',
      'twice',
      { receivedPaymentAmount: 500, method: 'Cash App', sentOn: '2026-10-21', note: '' },
      caller
    )
    expect(guests[0].payments).toHaveLength(1)
    expect(guests[0].payments[0]).toMatchObject({
      id: 'p1',
      status: 'confirmed',
      receivedPaymentAmount: 500,
    })
  })

  it('turns down a paid guest only with the refund ticked, frees their room and stops counting the payment', async () => {
    const { service, writes, guests } = setup({}, [paidGuest('paid', { roomId: 'r1' })])
    await expect(service.updateGuest('t1', 'paid', { status: 'declined' }, caller)).rejects.toThrow(
      /tick “Refund sent”/
    )
    await service.updateGuest('t1', 'paid', { status: 'declined', refundSent: true }, caller)
    expect(writes[0]).toMatchObject({
      status: 'declined',
      roomId: null,
      refundSentAt: expect.any(Date),
    })
    expect(guests[0].payments[0].status).toBe('refunded')
  })

  it('records a drop-out with the refund sent, keeps the payments, frees the room and emails the guest', async () => {
    const { service, writes, guests, emails } = setup({}, [
      paidGuest('jo', {
        status: 'approved',
        roomId: 'r1',
        payments: [payment('p1'), payment('p2', 'confirmed', 250)],
      }),
    ])
    await service.updateGuest('t1', 'jo', { dropOut: { refundCents: 250 } }, caller)
    expect(writes[0]).toMatchObject({
      status: 'declined',
      roomId: null,
      droppedOutAt: expect.any(Date),
      dropOutRefundCents: 250,
    })
    // Their payments stay as they arrived: the refund is one amount on the guest.
    expect(guests[0].payments.map((p) => p.status)).toEqual(['confirmed', 'confirmed'])
    expect(emails.sendToGuest).toHaveBeenCalledWith(
      'dropped_out',
      expect.anything(),
      expect.anything(),
      expect.any(String),
      { dropOut: { paid: '$7.50', kept: '$5', refund: '$2.50', gifted: false } }
    )
  })

  it('refuses a drop-out refund over what arrived, a guest not accepted, and a payment still to confirm', async () => {
    const { service } = setup({}, [
      paidGuest('jo', { status: 'approved' }),
      paidGuest('waiting'),
      guest('said', { status: 'approved', payments: [payment('p9', 'reported')] }),
    ])
    await expect(
      service.updateGuest('t1', 'jo', { dropOut: { refundCents: 501 } }, caller)
    ).rejects.toThrow(/can’t be more than jo paid/)
    await expect(
      service.updateGuest('t1', 'waiting', { dropOut: { refundCents: 0 } }, caller)
    ).rejects.toThrow(/Only an accepted guest/)
    await expect(
      service.updateGuest('t1', 'said', { dropOut: { refundCents: 0 } }, caller)
    ).rejects.toThrow(/Confirm it or mark it not received/)
  })

  it('changes a drop-out’s refund later, and putting them back clears the drop-out', async () => {
    const dropped = { status: 'declined', droppedOutAt: at, dropOutRefundCents: 0 }
    const { service, writes } = setup({}, [paidGuest('jo', dropped)])
    await service.updateGuest('t1', 'jo', { dropOut: { refundCents: 200 } }, caller)
    expect(writes[0]).toMatchObject({ droppedOutAt: at, dropOutRefundCents: 200 })
    await service.updateGuest('t1', 'jo', { status: 'approved' }, caller)
    expect(writes[1]).toMatchObject({
      status: 'approved',
      droppedOutAt: null,
      dropOutRefundCents: null,
    })
  })

  it('turns down an unpaid guest with no refund to send', async () => {
    const { service, writes } = setup({}, [guest('unpaid')])
    await service.updateGuest('t1', 'unpaid', { status: 'declined' }, caller)
    expect(writes[0]).toMatchObject({ status: 'declined' })
  })

  it('puts a refunded guest back to paying again, and never accepts them on the refunded payment', async () => {
    const refunded = payment('p1', 'refunded')
    const { service, writes } = setup({}, [
      guest('back', { status: 'declined', payments: [refunded], refundSentAt: at }),
    ])
    await expect(service.updateGuest('t1', 'back', { status: 'approved' }, caller)).rejects.toThrow(
      /was refunded/
    )
    await service.updateGuest('t1', 'back', { status: 'interested' }, caller)
    expect(writes[0]).toMatchObject({ status: 'interested', refundSentAt: null })
    expect(refunded.status).toBe('refunded')
  })

  it('lets an organizer move a guest accepted before payments were tracked', async () => {
    const { service, writes } = setup({}, [guest('old', { status: 'approved', agreement: null })])
    await service.updateGuest('t1', 'old', { roomId: null }, caller)
    expect(writes[0]).toMatchObject({ status: 'approved', roomId: null })
  })

  it('will not undo the payment of a guest who has a spot', async () => {
    const { service } = setup({}, [paidGuest('in', { status: 'approved' })])
    await expect(
      service.decidePayment('t1', 'p-in', { status: 'reported' }, caller)
    ).rejects.toThrow(/Put them back to waiting/)
  })

  it('records a refund only when turning a guest down', async () => {
    const { service } = setup({}, [paidGuest('paid')])
    await expect(service.updateGuest('t1', 'paid', { refundSent: true }, caller)).rejects.toThrow(
      /only when turning a guest down/
    )
  })

  it('on a first come trip, gives a freed spot to the guest whose spot was paid first', async () => {
    const later = new Date(at.getTime() + 3600_000)
    const { service, writes } = setup({ joinMode: 'first_come', maxGuests: 2 }, [
      paidGuest('in', { status: 'approved' }),
      paidGuest('early'),
      paidGuest('late', {}, later),
      guest('new', { payments: [payment('pn', 'reported')] }),
    ])
    await expect(service.updateGuest('t1', 'late', { status: 'approved' }, caller)).rejects.toThrow(
      /early’s payment was confirmed first/
    )
    // Confirming another payment while someone is ahead records it without a spot.
    await service.decidePayment('t1', 'pn', { status: 'confirmed' }, caller)
    expect(writes).toEqual([])
  })

  it('keeps who gets a spot fixed once guests have signed', async () => {
    const { service } = setup({}, [guest('signed')])
    await expect(service.update('t1', { joinMode: 'first_come' } as never, caller)).rejects.toThrow(
      /can’t change now/
    )
  })

  it('keeps whether the trip collects payments fixed once a guest has joined (issue #153)', async () => {
    const { service } = setup({}, [guest('signed')])
    await expect(
      service.update('t1', { joinMode: 'pay_first', collectsPayments: false } as never, caller)
    ).rejects.toThrow(/whether this trip collects payments can’t change now/)
  })

  it('undoing a refund counts again only the payments that refund covered', async () => {
    const earlier = new Date('2026-10-01T00:00:00Z')
    const old = { ...payment('old'), status: 'refunded', refundedAt: earlier }
    const { service, guests } = setup({}, [
      guest('maya', { status: 'declined', refundSentAt: at, payments: [old] }),
    ])
    guests[0].payments.push({
      ...payment('new'),
      guestId: 'maya',
      status: 'refunded',
      refundedAt: at,
    })
    await service.updateGuest('t1', 'maya', { refundSent: false }, caller)
    expect(guests[0].payments.map((p) => p.status)).toEqual(['refunded', 'confirmed'])
  })

  it('confirms no payment for a guest who was turned down', async () => {
    const { service } = setup({}, [
      guest('no', { status: 'declined', payments: [payment('p1', 'reported')] }),
    ])
    await expect(
      service.decidePayment('t1', 'p1', { status: 'confirmed' }, caller)
    ).rejects.toThrow(/was turned down/)
  })

  it('removes a payment the organizer logged instead of putting it back to waiting', async () => {
    const logged = { ...payment('p1'), loggedBy: 'organizer' }
    const { service, guests } = setup({ joinMode: 'accept_first' }, [
      guest('cash', { status: 'approved', payments: [logged] }),
    ])
    await expect(service.decidePayment('t1', 'p1', { status: 'reported' }, caller)).rejects.toThrow(
      /Remove a payment you logged/
    )
    await service.decidePayment('t1', 'p1', { status: 'not_received' }, caller)
    expect(guests[0].payments[0].status).toBe('not_received')
  })

  it('corrects what arrived on a confirmed payment', async () => {
    const { service, guests } = setup({}, [paidGuest('in', { status: 'approved' })])
    await service.decidePayment(
      't1',
      'p-in',
      { status: 'confirmed', receivedPaymentAmount: 450 },
      caller
    )
    expect(guests[0].payments[0]).toMatchObject({ status: 'confirmed', receivedPaymentAmount: 450 })
  })

  it('offers a waitlisted guest the spot that opened, and only them', async () => {
    const { service, writes } = setup({ maxGuests: 2 }, [
      paidGuest('in', { status: 'approved' }),
      guest('wait', { waitlistedAt: at }),
      guest('plain'),
    ])
    await expect(service.updateGuest('t1', 'plain', { offerSpot: true }, caller)).rejects.toThrow(
      /isn’t waiting on the waitlist/
    )
    await service.updateGuest('t1', 'wait', { offerSpot: true }, caller)
    expect(writes[0]).toMatchObject({ status: 'interested', offeredAt: expect.any(Date) })
  })

  it('emails a guest when they are offered a spot, and when the offer is taken back (issue #46)', async () => {
    const { service, emails } = setup({ maxGuests: 2 }, [guest('wait', { waitlistedAt: at })])
    await service.updateGuest('t1', 'wait', { offerSpot: true }, caller)
    await service.updateGuest('t1', 'wait', { withdrawOffer: true }, caller)
    expect(emails.sendToGuest.mock.calls.map(([kind, view]) => [kind, view.me.id])).toEqual([
      ['spot_offered', 'wait'],
      ['offer_withdrawn', 'wait'],
    ])
  })

  it('withdraws an offer nobody paid toward, putting the guest back on the waitlist', async () => {
    const { service, writes } = setup({ maxGuests: 2 }, [
      guest('offered', { waitlistedAt: at, offeredAt: at }),
      paidGuest('paid', { waitlistedAt: at, offeredAt: at }),
      guest('wait', { waitlistedAt: at }),
    ])
    await expect(
      service.updateGuest('t1', 'wait', { withdrawOffer: true }, caller)
    ).rejects.toThrow(/no offer to withdraw/)
    await expect(
      service.updateGuest('t1', 'paid', { withdrawOffer: true }, caller)
    ).rejects.toThrow(/Turn them down and send a refund/)
    await service.updateGuest('t1', 'offered', { withdrawOffer: true }, caller)
    expect(writes[0]).toMatchObject({ status: 'interested', offeredAt: null })
  })

  it('on an accept-first trip, gives a waitlisted guest the spot by accepting them', async () => {
    const { service } = setup({ joinMode: 'accept_first' }, [guest('wait', { waitlistedAt: at })])
    await expect(service.updateGuest('t1', 'wait', { offerSpot: true }, caller)).rejects.toThrow(
      /Accept wait to give them the spot/
    )
  })

  it('decides one transfer for several travelers at once, with what arrived for each', async () => {
    const shared = (id: string) => ({ ...payment(id, 'reported'), transferId: 'tr' })
    const { service, guests } = setup({}, [
      guest('ava', { payments: [shared('pa')] }),
      guest('ben', { payments: [shared('pb')] }),
    ])
    // One amount can't say how it splits; every share must be named.
    await expect(
      service.decidePayment('t1', 'pa', { status: 'confirmed', receivedPaymentAmount: 400 }, caller)
    ).rejects.toThrow(/each person/)
    await expect(
      service.decidePayment(
        't1',
        'pa',
        { status: 'confirmed', shares: [{ paymentId: 'pa', receivedPaymentAmount: 400 }] },
        caller
      )
    ).rejects.toThrow(/each person/)
    await service.decidePayment('t1', 'pb', { status: 'confirmed' }, caller)
    expect(guests.map((g) => g.payments[0].status)).toEqual(['confirmed', 'confirmed'])
    await service.decidePayment(
      't1',
      'pa',
      {
        status: 'confirmed',
        shares: [
          { paymentId: 'pa', receivedPaymentAmount: 500 },
          { paymentId: 'pb', receivedPaymentAmount: 300 },
        ],
      },
      caller
    )
    expect(guests.map((g) => g.payments[0].receivedPaymentAmount)).toEqual([500, 300])
    await service.decidePayment('t1', 'pb', { status: 'reported' }, caller)
    expect(guests.map((g) => g.payments[0].status)).toEqual(['reported', 'reported'])
  })
})

describe('an organizer going on their own trip (issue #53)', () => {
  it('takes a spot at once, with no agreement, owing nothing, and emails nobody', () => {
    const { service, guests, emails } = setup({ joinMode: 'accept_first' }, [])
    return service
      .goingToo(
        't1',
        { name: 'Sam Rivers', phone: '555-0199', email: 'sam@example.com', roomId: null },
        caller
      )
      .then((trip) => {
        expect(guests[0]).toMatchObject({ userId: 'u1', status: 'approved', firstName: 'Sam' })
        const me = trip.guests.find((g) => g.id === trip.myGuestId)!
        expect(me).toMatchObject({ organizer: true, signedAt: null, status: 'approved' })
        expect(me.terms).toMatchObject({ priceCents: 0, balanceCents: 0 })
        expect(emails.sendToGuest).not.toHaveBeenCalled()
      })
  })

  it('turns their own place as a guest into this one, and refuses when they’re already going', async () => {
    const mine = guest('mine', { userId: 'u1' })
    const { service, guests } = setup({}, [mine])
    await service.goingToo(
      't1',
      { name: 'Sam R', phone: '5550199', email: 's@example.com' },
      caller
    )
    expect(guests).toHaveLength(1)
    expect(guests[0].status).toBe('approved')
    await expect(
      service.goingToo('t1', { name: 'Sam R', phone: '5550199', email: 's@example.com' }, caller)
    ).rejects.toThrow(ConflictException)
  })

  it('takes the room they pick, and on a trip priced by room their part is that room’s price, paid', async () => {
    const rooms = [
      { id: 'king', name: 'King', capacity: 2, priceCents: 260_000 },
      { id: 'loft', name: 'Loft', capacity: 2, priceCents: 210_000 },
    ]
    const options = { costSplit: 'room', ownPartCents: 623_334 }
    const { service, guests } = setup({ rooms, options }, [])
    const trip = await service.goingToo(
      't1',
      { name: 'Sam Rivers', phone: '555-0199', email: 'sam@example.com', roomId: 'king' },
      caller
    )
    expect(guests[0]).toMatchObject({ roomId: 'king' })
    const me = trip.guests.find((g) => g.id === trip.myGuestId)!
    // Their share is the room's price, and what they put in still counts as paid: here more than their share.
    expect(me.terms).toMatchObject({
      priceCents: 260_000,
      paidCents: 623_334,
      balanceCents: -363_334,
    })
  })

  it('keeps what they put in as their share and paid until they pick a room', async () => {
    const options = { costSplit: 'room', ownPartCents: 623_334 }
    const { service } = setup(
      { rooms: [{ id: 'king', capacity: 2, priceCents: 260_000 }], options },
      []
    )
    const trip = await service.goingToo(
      't1',
      { name: 'Sam Rivers', phone: '555-0199', email: 'sam@example.com', roomId: null },
      caller
    )
    const me = trip.guests.find((g) => g.id === trip.myGuestId)!
    expect(me.terms).toMatchObject({ priceCents: 623_334, paidCents: 623_334, balanceCents: 0 })
  })

  it('refuses a room that isn’t on the trip', async () => {
    const { service } = setup({}, [])
    await expect(
      service.goingToo(
        't1',
        { name: 'Sam Rivers', phone: '555-0199', email: 'sam@example.com', roomId: 'elsewhere' },
        caller
      )
    ).rejects.toThrow(BadRequestException)
  })

  it('gives the spot back: the place goes when nothing was logged, and stays turned down when it was', async () => {
    const going = { userId: 'u1', status: 'approved', organizerGoingAt: at, agreement: null }
    const empty = setup({}, [guest('me', going)])
    await empty.service.notGoing('t1', caller)
    expect(empty.guests).toHaveLength(0)
    const logged = setup({}, [paidGuest('me', going)])
    await logged.service.notGoing('t1', caller)
    expect(logged.guests[0]).toMatchObject({ status: 'declined', roomId: null })
    await expect(logged.service.notGoing('t1', caller)).rejects.toThrow(BadRequestException)
  })
})

// Removing a guest added by mistake (issue #131): only with no payment ever recorded, and they go completely.
describe('removing a guest', () => {
  it('removes a guest with no payments, opens a gift they claimed and emails them', async () => {
    const gift = { guestId: 'oops', claimedAt: at }
    const { service, guests, emails, logged } = setup({}, [guest('oops'), guest('stays')], [gift])
    const trip = await service.removeGuest('t1', 'oops', caller)
    expect(guests.map((g) => g.id)).toEqual(['stays'])
    expect(logged).toEqual([
      expect.objectContaining({
        tripId: 't1',
        kind: 'change',
        actorUserId: 'u1',
        details: { what: 'guest_removed', name: 'oops X', giftReopened: true },
      }),
    ])
    expect(trip.guests.map((g) => g.id)).toEqual(['stays'])
    expect(gift).toEqual({ guestId: null, claimedAt: null })
    expect(emails.sendToGuest).toHaveBeenCalledWith(
      'guest_removed',
      expect.objectContaining({ me: expect.objectContaining({ id: 'oops' }) }),
      expect.objectContaining({ email: 'oops@example.com' }),
      expect.any(String)
    )
  })

  it('refuses a guest with any payment recorded, even one not received or refunded', async () => {
    for (const status of ['reported', 'confirmed', 'not_received', 'refunded']) {
      const { service, guests, emails, logged } = setup({}, [
        guest('paid', { payments: [payment('p1', status)] }),
      ])
      await expect(service.removeGuest('t1', 'paid', caller)).rejects.toThrow(BadRequestException)
      expect(guests).toHaveLength(1)
      expect(logged).toHaveLength(0)
      expect(emails.sendToGuest).not.toHaveBeenCalled()
    }
  })

  it('refuses an organizer going on the trip, who uses Not going', async () => {
    const { service, guests } = setup({}, [
      guest('me', { userId: 'u1', status: 'approved', organizerGoingAt: at, agreement: null }),
    ])
    await expect(service.removeGuest('t1', 'me', caller)).rejects.toThrow(BadRequestException)
    expect(guests).toHaveLength(1)
  })
})
