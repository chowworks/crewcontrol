import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsSystem } from '../core/tenant-context'
import { money } from '../join/agreement'
import { EmailsService } from '../messaging/emails.service'
import { dateRange, day } from '../messaging/email-context'
import { PrismaService } from '../prisma/prisma.service'
import { toOrganizerTrip } from '../trips/trip-mapper'
import {
  closingTime,
  closingZone,
  latePayments,
  joiningClosed,
  tripFull,
  tripStarted,
  type Guest,
  type OrganizerTrip,
  type StopUpdatesView,
  type TripKeyDate,
  type TripNudges,
  type TripReminders,
} from '../trips/trip-types'
import { TripsService } from '../trips/trips.service'
import {
  howLate,
  howSoon,
  isDue,
  isoDay,
  joinClosingDue,
  joinNudgeDue,
  JOIN_NUDGE_DAYS,
  lastDay,
  lastLateEmails,
  LATE_EMAIL_GAP_MS,
  mayEmailLate,
  organizerDateReminders,
  remindersFor,
  vendorReminder,
  type ReminderFor,
} from './reminder-plan'
import { forwardTo } from '../receipts/receipts-config'

const webUrl = () => (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',')[0].trim()
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

const withGuests = {
  guests: {
    orderBy: { createdAt: 'asc' },
    include: { agreement: true, payments: true, adjustments: true },
  },
  rooms: { orderBy: { position: 'asc' } },
  reminderSends: { select: { guestId: true, key: true, sentAt: true } },
  members: { select: { userId: true } },
} satisfies Prisma.TripInclude

const nameOf = (g: Pick<Guest, 'firstName' | 'lastName'>) => `${g.firstName} ${g.lastName}`.trim()

/**
 * Scheduled reminders (issue #12): once an hour the API sends what's due (reminder-plan.ts), each reminder once to
 * each guest, as trusted work since it reads every trip. Trip Control shows what goes out when and what went, and the
 * link in each reminder stops them for that guest on that trip.
 */
@Injectable()
export class RemindersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RemindersService.name)
  private timer?: NodeJS.Timeout

  constructor(
    private readonly prisma: PrismaService,
    private readonly trips: TripsService,
    private readonly emails: EmailsService,
    private readonly clerk: ClerkService
  ) {}

  onApplicationBootstrap() {
    // Not in tests; otherwise a minute after start, then hourly.
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return
    const tick = () => void this.run().catch((err) => this.logger.error(`Reminders failed: ${err}`))
    this.timer = setTimeout(() => {
      tick()
      this.timer = setInterval(tick, HOUR)
      this.timer.unref()
    }, 60 * 1000)
    this.timer.unref()
  }

  onModuleDestroy() {
    clearTimeout(this.timer)
    clearInterval(this.timer)
  }

  /** Sends every reminder due at `now` that a guest (or, for a vendor payment, an organizer) hasn't had. */
  async run(now = new Date()): Promise<number> {
    return (
      (await this.runGuests(now)) +
      (await this.runVendors(now)) +
      (await this.runOrganizerDates(now)) +
      (await this.runJoinNudges(now)) +
      (await this.runJoinClosing(now))
    )
  }

  /** Sends every guest reminder due at `now` that a guest hasn't had. Returns how many went. */
  private async runGuests(now: Date): Promise<number> {
    return runAsSystem(async () => {
      const rows = await this.prisma.trip.findMany({
        // A deleted trip sends nothing more, and a sample trip never sends (owner's decision, 2026-11-28).
        where: { endDate: { gte: isoDay(now) }, deletedAt: null, isSample: false },
        include: withGuests,
      })
      let sent = 0
      for (const row of rows) {
        const trip = toOrganizerTrip(row, 0)
        const raw = new Map(row.guests.map((g) => [g.id, g]))
        const had = new Set(row.reminderSends.map((s) => `${s.guestId} ${s.key}`))
        // A late email waits while the guest had one in the last 24 hours (a Nudge, say); it goes on a later run.
        const lastLate = lastLateEmails(row.reminderSends)
        const due = remindersFor(trip, trip.guests, (g) =>
          Boolean(raw.get(g.id)?.updatesStoppedAt)
        ).filter(
          (x) =>
            isDue(x.reminder, now) &&
            !had.has(`${x.guest.id} ${x.reminder.key}`) &&
            (x.reminder.kind !== 'late' || mayEmailLate(lastLate.get(x.guest.id), now))
        )
        if (due.length === 0) continue
        const replyTo = (await this.trips.organizerContact(trip.id))?.email || undefined
        for (const x of due) {
          if (!(await this.claim(trip, x))) continue
          await this.send(trip, x, raw.get(x.guest.id)!.updatesToken, replyTo, now)
          sent++
        }
      }
      if (sent) this.logger.log(`Sent ${sent} reminder${sent === 1 ? '' : 's'}`)
      return sent
    })
  }

  /**
   * Vendor payment reminders (issue #116): a week before an unpaid expense is due and the morning it's due, to each
   * owner and organizer of its trip. The mark on the expense is written first, so a second run (or a second API)
   * never sends it again. Returns how many emails went.
   */
  private async runVendors(now: Date): Promise<number> {
    return runAsSystem(async () => {
      const rows = await this.prisma.expense.findMany({
        where: {
          paidOn: null,
          dueOn: { gte: isoDay(now) },
          trip: { deletedAt: null, isSample: false, members: { some: {} } },
        },
        include: {
          trip: { select: { id: true, name: true, members: { select: { userId: true } } } },
        },
        orderBy: [{ dueOn: 'asc' }, { createdAt: 'asc' }],
      })
      let sent = 0
      for (const e of rows) {
        const stage = vendorReminder(e, now)
        if (!stage || !e.dueOn) continue
        const mark = stage === 'early' ? 'remindedEarlyFor' : 'remindedDueFor'
        const { count } = await this.prisma.expense.updateMany({
          where: {
            id: e.id,
            paidOn: null,
            dueOn: e.dueOn,
            OR: [{ [mark]: null }, { [mark]: { not: e.dueOn } }],
          },
          data: { [mark]: e.dueOn },
        })
        if (count === 0) continue
        const people = await this.clerk.people(e.trip.members.map((m) => m.userId))
        for (const person of people.values()) {
          if (!person.email) continue
          const ok = await this.emails.sendVendorReminder(
            {
              firstName: person.name.split(' ')[0] || 'there',
              tripName: e.trip.name,
              payee: e.payee,
              description: e.description,
              amount: money(e.amountCents),
              dueDate: day(e.dueOn),
              when: howSoon(e.dueOn, isoDay(now)),
              dueToday: stage === 'due',
              link: `${webUrl()}/organize/${e.trip.id}/control`,
            },
            person.email,
            e.trip.id
          )
          if (ok) sent++
        }
      }
      if (sent) this.logger.log(`Sent ${sent} vendor payment reminder${sent === 1 ? '' : 's'}`)
      return sent
    })
  }

  /**
   * Reminders about key dates only organizers see (issue #117): to each owner and organizer of the trip, on the
   * morning the date's reminder asks for. Sent whether or not the trip still has the paid feature, as a date ticked
   * already keeps working. The sent line is written first, so a second run never sends it again. Returns how many
   * emails went.
   */
  private async runOrganizerDates(now: Date): Promise<number> {
    return runAsSystem(async () => {
      const rows = await this.prisma.trip.findMany({
        where: {
          endDate: { gte: isoDay(now) },
          deletedAt: null,
          isSample: false,
          members: { some: {} },
        },
        select: {
          id: true,
          name: true,
          keyDates: true,
          members: { select: { userId: true } },
          organizerReminders: { select: { key: true } },
        },
      })
      let sent = 0
      for (const row of rows) {
        const had = new Set(row.organizerReminders.map((r) => r.key))
        const due = organizerDateReminders(row.keyDates as unknown as TripKeyDate[]).filter(
          (r) => isDue(r, now) && !had.has(r.key)
        )
        for (const r of due) {
          try {
            await this.prisma.organizerReminderSend.create({ data: { tripId: row.id, key: r.key } })
          } catch (err) {
            if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
              continue
            throw err
          }
          const people = await this.clerk.people(row.members.map((m) => m.userId))
          for (const person of people.values()) {
            if (!person.email) continue
            const ok = await this.emails.sendOrganizerDateReminder(
              {
                firstName: person.name.split(' ')[0] || 'there',
                tripName: row.name,
                label: r.label,
                date: day(r.date),
                when: howSoon(r.date, isoDay(now)),
                link: `${webUrl()}/organize/${row.id}/control`,
              },
              person.email,
              row.id
            )
            if (ok) sent++
          }
        }
      }
      if (sent) this.logger.log(`Sent ${sent} organizer date reminder${sent === 1 ? '' : 's'}`)
      return sent
    })
  }

  /**
   * Join nudges (issue #176): someone who signed in on a trip's join page and never finished joining is emailed 2 days
   * later and a week later (joinNudgeDue), when the trip has join nudges on. Never while the trip is unpublished, a
   * save the date, full or started; never once they're on the trip or run it; never to someone who came from a gift
   * link or holds an open gift for their email (no spoiled surprise); never after they stopped these emails. The count
   * on the row goes up before the email goes, so a second run never sends it again. Returns how many went.
   */
  private async runJoinNudges(now: Date): Promise<number> {
    return runAsSystem(async () => {
      const starts = await this.prisma.joinStart.findMany({
        where: {
          nudges: { lt: JOIN_NUDGE_DAYS.length },
          fromGift: false,
          updatesStoppedAt: null,
          // Past the last nudge's window nothing is due; this only keeps the read small.
          startedAt: { gte: new Date(now.getTime() - 15 * DAY) },
          trip: {
            deletedAt: null,
            isSample: false,
            published: true,
            saveTheDate: false,
            startDate: { gt: isoDay(now) },
          },
        },
        orderBy: { startedAt: 'asc' },
      })
      const due = starts.filter((s) => joinNudgeDue(s.startedAt, s.nudges, now) !== null)
      let sent = 0
      for (const tripId of new Set(due.map((s) => s.tripId))) {
        const row = await this.prisma.trip.findUniqueOrThrow({
          where: { id: tripId },
          include: { ...withGuests, gifts: { where: { cancelledAt: null } } },
        })
        const trip = toOrganizerTrip(row, 0)
        if (
          !trip.options.joinNudges ||
          tripStarted(trip, now) ||
          joiningClosed(trip, now) ||
          tripFull(trip)
        )
          continue
        const members = new Set(row.members.map((m) => m.userId))
        const onTrip = new Set(row.guests.flatMap((g) => [g.userId, g.managedByUserId]))
        const giftEmails = new Set(
          row.gifts.filter((g) => g.gift && !g.claimedAt && g.email).map((g) => g.email!)
        )
        const replyTo = (await this.trips.organizerContact(trip.id))?.email || undefined
        for (const s of due.filter((x) => x.tripId === tripId)) {
          if (members.has(s.userId) || onTrip.has(s.userId)) continue
          if (
            giftEmails.size > 0 &&
            (await this.clerk.verifiedEmails(s.userId)).some((e) => giftEmails.has(e.toLowerCase()))
          )
            continue
          const n = joinNudgeDue(s.startedAt, s.nudges, now)!
          const { count } = await this.prisma.joinStart.updateMany({
            where: { id: s.id, nudges: s.nudges },
            data: { nudges: n },
          })
          if (count === 0) continue
          const person = (await this.clerk.people([s.userId])).get(s.userId)
          if (!person?.email) continue
          const ok = await this.emails.sendJoinNudge(
            {
              firstName: person.name.split(' ')[0] || 'there',
              tripName: trip.name,
              dates: dateRange(trip.startDate, trip.endDate),
              organizerName: trip.organizerName,
              link: `${webUrl()}/t/${trip.slug}/join`,
            },
            `${webUrl()}/stop/${s.updatesToken}`,
            person.email,
            replyTo,
            trip.id
          )
          if (ok) sent++
        }
      }
      if (sent) this.logger.log(`Sent ${sent} join nudge${sent === 1 ? '' : 's'}`)
      return sent
    })
  }

  /**
   * "Joining closes soon" (issue #182): JOIN_CLOSE_REMINDER_DAYS days before a trip's closing time, everyone on its
   * Interested list who hasn't joined, run it or stopped updates gets one email, once each (closeRemindedAt is set
   * before it goes, so a second run never sends it again). Not while the trip is unpublished, a save the date, full or
   * a sample. Returns how many went.
   */
  private async runJoinClosing(now: Date): Promise<number> {
    return runAsSystem(async () => {
      const rows = await this.prisma.trip.findMany({
        where: {
          joinClosesAt: { not: null },
          deletedAt: null,
          isSample: false,
          published: true,
          saveTheDate: false,
          startDate: { gt: isoDay(now) },
          interest: { some: { closeRemindedAt: null, updatesStoppedAt: null } },
        },
        include: { ...withGuests, gifts: { where: { cancelledAt: null } } },
      })
      let sent = 0
      for (const row of rows) {
        const trip = toOrganizerTrip(row, 0)
        if (!joinClosingDue(trip, now) || tripStarted(trip, now) || tripFull(trip)) continue
        const members = new Set(row.members.map((m) => m.userId))
        const onTrip = new Set(row.guests.flatMap((g) => [g.userId, g.managedByUserId]))
        const people = await this.prisma.tripInterest.findMany({
          where: { tripId: row.id, closeRemindedAt: null, updatesStoppedAt: null },
          orderBy: { createdAt: 'asc' },
        })
        const replyTo = (await this.trips.organizerContact(trip.id))?.email || undefined
        for (const p of people) {
          if (members.has(p.userId) || onTrip.has(p.userId)) continue
          const { count } = await this.prisma.tripInterest.updateMany({
            where: { id: p.id, closeRemindedAt: null },
            data: { closeRemindedAt: now },
          })
          if (count === 0) continue
          const ok = await this.emails.sendJoinClosing(
            {
              firstName: p.firstName,
              tripName: trip.name,
              dates: dateRange(trip.startDate, trip.endDate),
              organizerName: trip.organizerName,
              link: `${webUrl()}/t/${trip.slug}/join`,
              closes: closingTime(trip.joinClosesAt!, closingZone(trip)),
            },
            `${webUrl()}/stop/${p.updatesToken}`,
            p.email,
            replyTo,
            trip.id
          )
          if (ok) sent++
        }
      }
      if (sent) this.logger.log(`Sent ${sent} joining-closes email${sent === 1 ? '' : 's'}`)
      return sent
    })
  }

  /** Writes the sent line first, so a second run (or a second API) never sends it again. False if it's there. */
  private async claim(trip: OrganizerTrip, { guest, reminder: r }: ReminderFor): Promise<boolean> {
    try {
      await this.prisma.reminderSend.create({
        data: {
          tripId: trip.id,
          guestId: guest.id,
          key: r.key,
          date: r.date,
          label: r.kind === 'late' ? `Late nudge: ${r.label}` : r.label,
          paymentDue: r.kind !== 'date',
        },
      })
      return true
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false
      throw err
    }
  }

  private async send(
    trip: OrganizerTrip,
    { guest: g, reminder: r, owedCents }: ReminderFor,
    token: string,
    replyTo: string | undefined,
    now: Date
  ): Promise<void> {
    const room = g.roomId ? await this.prisma.room.findFirst({ where: { id: g.roomId } }) : null
    const paymentDue = r.kind !== 'date'
    await this.emails.sendToGuest(
      r.kind === 'late' ? 'payment_late' : paymentDue ? 'payment_reminder' : 'date_reminder',
      { trip: { ...trip, rooms: room ? [{ id: room.id, name: room.name }] : [] }, me: g },
      {
        email: g.email,
        phone: g.phone,
        paymentMethods: trip.paymentMethods,
        paymentInstructions: trip.paymentInstructions,
        receiptsEmail: forwardTo(trip.receipts.address),
        replyTo,
      },
      webUrl(),
      {
        reminder: {
          label: r.label,
          date: day(r.date),
          when: howSoon(r.date, isoDay(now)),
          paymentDue,
          amountDue: paymentDue ? money(owedCents) : '',
          late: r.kind === 'late' ? howLate(r.date, isoDay(now)) : '',
        },
        stopLink: `${webUrl()}/stop/${token}`,
      }
    )
  }

  /**
   * Trip Control's Nudge button on a late payment (issue #170): emails the guest the late payment nudge now, and it
   * shows under Sent in the Reminders section. At most one late email (this or the scheduled ones) every 24 hours, for
   * all the trip's organizers together. Not to a guest who stopped updates for this trip.
   */
  async nudge(tripId: string, guestId: string, caller: Caller, now = new Date()): Promise<void> {
    const trip = await this.trips.get(tripId, caller)
    const late = latePayments(trip, now).find((l) => l.guest.id === guestId)
    if (!late) throw new BadRequestException('They’re not behind on a payment any more.')
    const first = late.guest.firstName
    await runAsSystem(async () => {
      const raw = await this.prisma.guest.findFirst({
        where: { id: guestId, tripId },
        select: { updatesToken: true, updatesStoppedAt: true },
      })
      if (!raw) throw new BadRequestException('They’re not on this trip any more.')
      const last = (await this.lateEmailTimes(tripId, guestId)).get(guestId)
      if (!mayEmailLate(last, now))
        throw new ConflictException(`${first} got a late payment email in the last 24 hours.`)
      if (raw.updatesStoppedAt)
        throw new ConflictException(
          `${first} stopped reminders for this trip, so we can’t email them. Text them instead.`
        )
      const x: ReminderFor = {
        reminder: {
          key: `nudge:${late.n}:${late.dueOn}:${isoDay(now)}`,
          kind: 'late',
          date: late.dueOn,
          sendOn: isoDay(now),
          label: `Payment ${late.n} of ${late.count}`,
        },
        guest: late.guest,
        owedCents: late.owedCents,
      }
      if (!(await this.claim(trip, x)))
        throw new ConflictException(`${first} got a late payment email in the last 24 hours.`)
      const replyTo = (await this.trips.organizerContact(trip.id))?.email || undefined
      await this.send(trip, x, raw.updatesToken, replyTo, now)
    })
  }

  /** When each guest on the trip last got a late payment email, so Trip Control can say so on Nudge. */
  async lastNudges(tripId: string, caller: Caller, now = new Date()): Promise<TripNudges> {
    await this.trips.get(tripId, caller)
    const last = await this.lateEmailTimes(tripId)
    const out: TripNudges = { last: {} }
    for (const [guestId, at] of last)
      if (now.getTime() - at.getTime() < LATE_EMAIL_GAP_MS) out.last[guestId] = at.toISOString()
    return out
  }

  private async lateEmailTimes(tripId: string, guestId?: string): Promise<Map<string, Date>> {
    const sends = await this.prisma.reminderSend.findMany({
      where: {
        tripId,
        ...(guestId ? { guestId } : {}),
        OR: [{ key: { startsWith: 'nudge:' } }, { key: { contains: ':late' } }],
      },
      select: { guestId: true, key: true, sentAt: true },
    })
    return lastLateEmails(sends)
  }

  /** Trip Control's Reminders section: what goes out when and to whom, what went, and who stopped them. */
  async forTrip(id: string, caller: Caller, now = new Date()): Promise<TripReminders> {
    const trip = await this.trips.get(id, caller)
    const today = isoDay(now)
    const stoppedIds = new Set(
      (
        await this.prisma.guest.findMany({
          where: { tripId: id, updatesStoppedAt: { not: null } },
          select: { id: true },
        })
      ).map((g) => g.id)
    )
    const sends = await this.prisma.reminderSend.findMany({
      where: { tripId: id },
      orderBy: { sentAt: 'asc' },
    })
    const byId = new Map(trip.guests.map((g) => [g.id, g]))
    const sent = new Map<string, TripReminders['sent'][number]>()
    for (const s of sends) {
      const line = sent.get(s.key) ?? {
        date: s.date,
        label: s.label,
        paymentDue: s.paymentDue,
        sentAt: s.sentAt.toISOString(),
        to: [],
      }
      const g = byId.get(s.guestId)
      if (g) line.to.push(nameOf(g))
      sent.set(s.key, line)
    }
    const had = new Set(sends.map((s) => `${s.guestId} ${s.key}`))
    // What's still to go, one line per reminder: guests whose plans have the same date share it.
    const upcoming = new Map<string, TripReminders['upcoming'][number]>()
    for (const { reminder: r, guest } of remindersFor(trip, trip.guests, (g) =>
      stoppedIds.has(g.id)
    )) {
      if (lastDay(r) < today || had.has(`${guest.id} ${r.key}`)) continue
      const line = upcoming.get(r.key) ?? {
        date: r.date,
        label: r.kind === 'late' ? `Late nudge: ${r.label}` : r.label,
        paymentDue: r.kind !== 'date',
        sendOn: r.sendOn,
        to: [],
      }
      line.to.push(nameOf(guest))
      upcoming.set(r.key, line)
    }
    return {
      upcoming: [...upcoming.values()],
      sent: [...sent.values()].sort((a, b) => b.sentAt.localeCompare(a.sentAt)),
      stopped: trip.guests.filter((g) => stoppedIds.has(g.id)).map(nameOf),
    }
  }

  /**
   * The "Stop updates for this trip" page: whose link it is, a guest's or (issue #77) someone's on the Interested list.
   * Trusted work, since the link names no trip.
   */
  async stopView(token: string): Promise<StopUpdatesView> {
    const g = await runAsSystem(() =>
      this.prisma.guest.findUnique({
        where: { updatesToken: token },
        select: { firstName: true, updatesStoppedAt: true, trip: { select: { name: true } } },
      })
    )
    const who =
      g ??
      (await runAsSystem(() =>
        this.prisma.tripInterest.findUnique({
          where: { updatesToken: token },
          select: { firstName: true, updatesStoppedAt: true, trip: { select: { name: true } } },
        })
      ))
    if (who)
      return {
        tripName: who.trip.name,
        firstName: who.firstName,
        stopped: who.updatesStoppedAt !== null,
        interested: !g,
        joining: false,
      }
    // A join nudge's link (issue #176): someone who started joining, named as they signed in.
    const start = await runAsSystem(() =>
      this.prisma.joinStart.findUnique({
        where: { updatesToken: token },
        select: { userId: true, updatesStoppedAt: true, trip: { select: { name: true } } },
      })
    )
    if (!start) throw new NotFoundException('This link doesn’t work any more')
    const person = (await this.clerk.people([start.userId])).get(start.userId)
    return {
      tripName: start.trip.name,
      firstName: person?.name.split(' ')[0] || 'Hi',
      stopped: start.updatesStoppedAt !== null,
      interested: false,
      joining: true,
    }
  }

  /** Stops reminders and announcement emails for whoever's link it is, or starts them again. */
  async setStopped(token: string, stopped: boolean): Promise<StopUpdatesView> {
    await this.stopView(token)
    const data = { updatesStoppedAt: stopped ? new Date() : null }
    await runAsSystem(async () => {
      const { count } = await this.prisma.guest.updateMany({ where: { updatesToken: token }, data })
      if (count > 0) return
      const { count: interested } = await this.prisma.tripInterest.updateMany({
        where: { updatesToken: token },
        data,
      })
      if (interested === 0)
        await this.prisma.joinStart.updateMany({ where: { updatesToken: token }, data })
    })
    return this.stopView(token)
  }
}
