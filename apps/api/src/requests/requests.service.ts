import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common'
import { Prisma } from '@prisma/client'
import type { Caller } from '../auth/caller'
import { ClerkService } from '../auth/clerk.service'
import { runAsPublic, runAsSystem } from '../core/tenant-context'
import { day } from '../messaging/email-context'
import { MembershipsService } from '../memberships/memberships.service'
import { EmailsService } from '../messaging/emails.service'
import { PrismaService } from '../prisma/prisma.service'
import { recordChange } from '../trips/trip-changes'
import {
  ANSWERS_KEPT_DAYS,
  DEFAULT_TIME_ZONE,
  knownTimeZone,
  tripToday,
  type MyRequest,
  type OrganizerTrip,
  type RequestAnswers,
  type RequestAudience,
  type RequestExport,
  type RequestGuest,
  type RequestInput,
  type RequestStatus,
  type TripRequest,
} from '../trips/trip-types'
import { toOrganizerTrip } from '../trips/trip-mapper'
import { TripsService } from '../trips/trips.service'
import { openAnswers, sealAnswers } from './answer-crypto'
import { parseAnswers, storedQuestions } from './request-input'

/** A trip as the emails read it (as scheduled reminders load it). */
const WITH_GUESTS = {
  guests: {
    orderBy: { createdAt: 'asc' },
    include: { agreement: true, payments: true, adjustments: true },
  },
  rooms: { orderBy: { position: 'asc' } },
  reminderSends: { select: { guestId: true, key: true } },
  members: { select: { userId: true } },
} satisfies Prisma.TripInclude

/** The longest sealed answers the database takes (GuestRequestAnswer_sealed_check). */
const SEALED_MAX = 60000

const webUrl = () => (process.env.FRONTEND_URL ?? 'http://localhost:5173').split(',')[0].trim()
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

/** The day answers to a trip's requests are deleted: ANSWERS_KEPT_DAYS after its last day, YYYY-MM-DD. */
export function deleteOn(endDate: string): string {
  const d = new Date(`${endDate}T00:00:00Z`)
  return new Date(d.getTime() + ANSWERS_KEPT_DAYS * DAY).toISOString().slice(0, 10)
}

/** The hour a scheduled request goes out on its day, on the trip's own clock: 9 AM. */
export const SEND_HOUR = 9

/** Whether a request scheduled for `sendOn` goes out at `now`: 9 AM of its day on the trip's clock has come. */
export function sendDue(sendOn: string, timeZone: string, now = new Date()): boolean {
  const today = tripToday(timeZone, now)
  if (today !== sendOn) return today > sendOn
  const zone = knownTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(
      now
    )
  )
  return hour >= SEND_HOUR
}

/** The guest rows a request reads: who they are, where they stand, and whose account they belong to. */
const GUEST_FIELDS = {
  id: true,
  firstName: true,
  lastName: true,
  status: true,
  waitlistedAt: true,
  userId: true,
  managedByUserId: true,
  createdAt: true,
} satisfies Prisma.GuestSelect
type GuestRow = Prisma.GuestGetPayload<{ select: typeof GUEST_FIELDS }>

/**
 * Who a request asks now: accepted guests, or ('joined') everyone who signed and is neither turned down nor waiting
 * on the waitlist. Worked out when read, so a guest accepted after it was sent is asked too.
 */
export function asks(
  g: Pick<GuestRow, 'status' | 'waitlistedAt'>,
  audience: RequestAudience
): boolean {
  if (g.status === 'approved') return true
  return audience === 'joined' && g.status === 'interested' && g.waitlistedAt === null
}

const fullName = (g: Pick<GuestRow, 'firstName' | 'lastName'>) =>
  `${g.firstName} ${g.lastName}`.trim()

/** A CSV cell: quoted, and a leading = + - @ made harmless so a spreadsheet doesn't run it as a formula. */
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`

/** "Feb 11, 2027 1:15 PM" for a date-and-time answer (the trip's own clock, as typed). */
export function whenText(v: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(v)
  if (!m) return v
  const h = Number(m[2])
  return `${day(m[1])} ${h % 12 || 12}:${m[3]} ${h < 12 ? 'AM' : 'PM'}`
}

/**
 * Requests to guests (issue #18; owner's decisions, 2026-10-29 and 2026-11-28). An organizer asks every guest on the
 * trip the same questions; each guest (or who looks after them) answers on their trip page, and an organizer can answer
 * for someone who told them another way. Answers are sealed with a key apart from the database (answer-crypto.ts), are
 * never on the trip page or in the admin's read-only view, and the hourly run deletes them ANSWERS_KEPT_DAYS after the
 * trip ends. Every download is noted in the trip log, never what it held. Organizers work as members of the trip;
 * guests as themselves, whom row-level security keeps to their own answers (migration 20261129010000_guest_requests).
 */
@Injectable()
export class RequestsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RequestsService.name)
  private timer?: NodeJS.Timeout

  constructor(
    private readonly prisma: PrismaService,
    private readonly trips: TripsService,
    private readonly clerk: ClerkService,
    private readonly emails: EmailsService,
    private readonly memberships: MembershipsService
  ) {}

  /**
   * The trip, for its organizers, when it has the Trip Guest Questionnaire, a paid feature (owner's decision, 2026-11-30):
   * without it everything is locked, requests and answers too, until an owner has it again.
   */
  private async paidTrip(id: string, caller: Caller): Promise<OrganizerTrip> {
    const trip = await this.trips.get(id, caller)
    if (!(await this.memberships.tripHas(id, 'guest_requests')))
      throw new ForbiddenException('The Trip Guest Questionnaire is a paid feature')
    return trip
  }

  onApplicationBootstrap() {
    // Not in tests; otherwise two minutes after start, then hourly.
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return
    const tick = () =>
      void this.sendScheduled()
        .catch((err) => this.logger.error(`Sending scheduled requests failed: ${err}`))
        .then(() => this.deleteOldAnswers())
        .catch((err) => this.logger.error(`Deleting old answers failed: ${err}`))
    this.timer = setTimeout(
      () => {
        tick()
        this.timer = setInterval(tick, HOUR)
        this.timer.unref()
      },
      2 * 60 * 1000
    )
    this.timer.unref()
  }

  onModuleDestroy() {
    clearTimeout(this.timer)
    clearInterval(this.timer)
  }

  // ── Trip Control ─────────────────────────────────────────────────────────────

  /** Every request on the trip, open ones first, newest first within each, with every guest it asks now. */
  async forTrip(id: string, caller: Caller): Promise<TripRequest[]> {
    const trip = await this.paidTrip(id, caller)
    const [rows, guests] = await Promise.all([
      this.prisma.guestRequest.findMany({
        where: { tripId: id },
        include: { answers: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.guest.findMany({
        where: { tripId: id },
        select: GUEST_FIELDS,
        orderBy: { createdAt: 'asc' },
      }),
    ])
    const order = ['open', 'scheduled', 'closed']
    return [...rows]
      .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))
      .map((r) => {
        const byGuest = new Map(r.answers.map((a) => [a.guestId, a]))
        const list: RequestGuest[] = guests
          .filter((g) => asks(g, r.audience as RequestAudience))
          .map((g) => {
            const a = byGuest.get(g.id)
            return {
              guestId: g.id,
              guestName: fullName(g),
              answer: a
                ? {
                    answers: this.open(a.answers, r.id, g.id),
                    answeredByName:
                      a.answeredByUserId && a.answeredByUserId === g.userId
                        ? null
                        : a.answeredByName,
                    updatedAt: a.updatedAt.toISOString(),
                  }
                : null,
            }
          })
        // Waiting first, then answered, each in the order they joined.
        list.sort((a, b) => Number(a.answer !== null) - Number(b.answer !== null))
        return {
          id: r.id,
          title: r.title,
          note: r.note,
          audience: r.audience as RequestAudience,
          dueDate: r.dueDate,
          questions: storedQuestions(r.questions),
          status: r.status as RequestStatus,
          sendOn: r.sendOn,
          createdByName: r.createdByName,
          createdAt: r.createdAt.toISOString(),
          closedAt: r.closedAt?.toISOString() ?? null,
          remindedAt: r.remindedAt?.toISOString() ?? null,
          deleteOn: deleteOn(trip.endDate),
          answersDeletedAt: r.answersDeletedAt?.toISOString() ?? null,
          guests: list,
        }
      })
  }

  /**
   * Sends a new request to the guests it asks and emails each of them, or schedules it for its `sendOn` day (the hourly
   * run sends it then; nobody sees it before).
   */
  async create(id: string, input: RequestInput, caller: Caller): Promise<TripRequest[]> {
    const trip = await this.paidTrip(id, caller)
    if (deleteOn(trip.endDate) <= tripToday(trip.timeZone))
      throw new BadRequestException('This trip ended more than 30 days ago')
    const later = this.later(input, trip)
    const to = await this.asked(id, input.audience)
    if (to.length === 0 && !later)
      throw new BadRequestException(
        input.audience === 'accepted'
          ? 'Nobody is accepted on the trip yet'
          : 'Nobody has signed up yet'
      )
    const from = await this.firstName(caller, trip)
    await this.prisma.guestRequest.create({
      data: {
        tripId: id,
        title: input.title,
        note: input.note,
        audience: input.audience,
        dueDate: input.dueDate,
        questions: input.questions as unknown as Prisma.InputJsonValue,
        status: later ? 'scheduled' : 'open',
        sendOn: later ? input.sendOn : null,
        createdByUserId: caller.userId,
        createdByName: from,
      },
    })
    await recordChange(this.prisma, id, caller, {
      what: 'request',
      action: later ? 'scheduled' : 'sent',
      title: input.title,
    })
    if (!later)
      await this.email(
        'request_sent',
        trip,
        to.map((g) => g.id),
        input,
        from,
        await this.replyTo(caller.userId)
      )
    return this.forTrip(id, caller)
  }

  /**
   * Saves changes to an open or scheduled request. A question someone already answered keeps how it's answered (its
   * kind), so no answer turns into nonsense; the organizer adds a new question instead. Nobody is emailed, except that a
   * scheduled request changed to go out now is sent at once, as a new one is.
   */
  async update(
    id: string,
    rid: string,
    input: RequestInput,
    caller: Caller
  ): Promise<TripRequest[]> {
    const trip = await this.paidTrip(id, caller)
    const row = await this.find(id, rid)
    if (row.status === 'closed') throw new BadRequestException('Reopen the request to change it')
    // Once sent it stays sent: the day it goes out only applies to one still waiting.
    const scheduled = row.status === 'scheduled'
    const later = scheduled && this.later(input, trip, row.sendOn)
    const sendNow = scheduled && !later
    const to = sendNow ? await this.asked(id, input.audience) : []
    if (sendNow && to.length === 0)
      throw new BadRequestException(
        input.audience === 'accepted'
          ? 'Nobody is accepted on the trip yet'
          : 'Nobody has signed up yet'
      )
    if (row.answers.length > 0) {
      const before = new Map(storedQuestions(row.questions).map((q) => [q.id, q]))
      const changed = input.questions.find(
        (q) => before.has(q.id) && before.get(q.id)!.kind !== q.kind
      )
      if (changed)
        throw new BadRequestException(
          `Guests already answered “${changed.label}”, so it can’t change how it’s answered. Add a new question instead.`
        )
    }
    // Only if it's still as read: the hourly run may have just sent a scheduled one.
    const { count } = await this.prisma.guestRequest.updateMany({
      where: { id: rid, tripId: id, status: row.status },
      data: {
        title: input.title,
        note: input.note,
        audience: input.audience,
        dueDate: input.dueDate,
        questions: input.questions as unknown as Prisma.InputJsonValue,
        ...(scheduled && {
          status: later ? 'scheduled' : 'open',
          sendOn: later ? input.sendOn : null,
          ...(sendNow && { createdAt: new Date() }),
        }),
      },
    })
    if (!count)
      throw new BadRequestException(
        'It just went out or was closed. Close this and look again before changing it'
      )
    await recordChange(this.prisma, id, caller, {
      what: 'request',
      action: sendNow ? 'sent' : 'edited',
      title: input.title,
    })
    if (sendNow)
      await this.email(
        'request_sent',
        trip,
        to.map((g) => g.id),
        input,
        row.createdByName,
        await this.replyTo(caller.userId)
      )
    return this.forTrip(id, caller)
  }

  /** Deletes a scheduled request before it goes out. A sent one is closed instead, so its answers are kept. */
  async unschedule(id: string, rid: string, caller: Caller): Promise<TripRequest[]> {
    await this.paidTrip(id, caller)
    const row = await this.find(id, rid)
    const { count } = await this.prisma.guestRequest.deleteMany({
      where: { id: rid, tripId: id, status: 'scheduled' },
    })
    if (!count) throw new BadRequestException('It has gone out already, so close it instead')
    await recordChange(this.prisma, id, caller, {
      what: 'request',
      action: 'unscheduled',
      title: row.title,
    })
    return this.forTrip(id, caller)
  }

  /** Closes a request (guests can't answer or change answers any more), or opens it again. */
  async setOpen(id: string, rid: string, open: boolean, caller: Caller): Promise<TripRequest[]> {
    await this.paidTrip(id, caller)
    const row = await this.find(id, rid)
    if (row.status === 'scheduled')
      throw new BadRequestException('It hasn’t gone out yet. Edit it to send it now, or delete it')
    if (open && row.answersDeletedAt)
      throw new BadRequestException(
        'Its answers were deleted after the trip, so it can’t be reopened'
      )
    const { count } = await this.prisma.guestRequest.updateMany({
      where: { id: rid, tripId: id, status: open ? 'closed' : 'open' },
      data: open ? { status: 'open', closedAt: null } : { status: 'closed', closedAt: new Date() },
    })
    if (count)
      await recordChange(this.prisma, id, caller, {
        what: 'request',
        action: open ? 'reopened' : 'closed',
        title: row.title,
      })
    return this.forTrip(id, caller)
  }

  /** Emails a reminder to each guest it asks who hasn't answered. At most once an hour. Returns how many. */
  async remind(
    id: string,
    rid: string,
    caller: Caller
  ): Promise<{ reminded: number; requests: TripRequest[] }> {
    const trip = await this.paidTrip(id, caller)
    const row = await this.find(id, rid)
    if (row.status !== 'open') throw new BadRequestException('The request is closed')
    if (row.remindedAt && Date.now() - row.remindedAt.getTime() < HOUR)
      throw new BadRequestException('You reminded them less than an hour ago')
    const answered = new Set(row.answers.map((a) => a.guestId))
    const waiting = (await this.asked(id, row.audience as RequestAudience)).filter(
      (g) => !answered.has(g.id)
    )
    if (waiting.length === 0) throw new BadRequestException('Everyone has answered')
    // Only one organizer's press sends, if two press at once.
    const { count } = await this.prisma.guestRequest.updateMany({
      where: {
        id: rid,
        tripId: id,
        OR: [{ remindedAt: null }, { remindedAt: { lt: new Date(Date.now() - HOUR) } }],
      },
      data: { remindedAt: new Date() },
    })
    if (!count) throw new BadRequestException('You reminded them less than an hour ago')
    const input = {
      title: row.title,
      note: row.note,
      dueDate: row.dueDate,
      questions: storedQuestions(row.questions),
    }
    await this.email(
      'request_reminder',
      trip,
      waiting.map((g) => g.id),
      input,
      row.createdByName,
      await this.replyTo(caller.userId)
    )
    await recordChange(this.prisma, id, caller, {
      what: 'request',
      action: 'reminded',
      title: row.title,
      count: waiting.length,
    })
    return { reminded: waiting.length, requests: await this.forTrip(id, caller) }
  }

  /** An organizer answers for a guest who told them another way. Noted in the trip log (never the answers). */
  async answerFor(
    id: string,
    rid: string,
    guestId: string,
    raw: unknown,
    caller: Caller
  ): Promise<TripRequest[]> {
    const trip = await this.paidTrip(id, caller)
    const row = await this.find(id, rid)
    if (row.answersDeletedAt)
      throw new BadRequestException('Its answers were deleted after the trip')
    if (row.status === 'scheduled') throw new BadRequestException('It hasn’t gone out yet')
    const guest = await this.prisma.guest.findFirst({
      where: { id: guestId, tripId: id },
      select: GUEST_FIELDS,
    })
    if (!guest || !asks(guest, row.audience as RequestAudience))
      throw new NotFoundException('That guest isn’t asked this request')
    const answers = parseAnswers(raw, storedQuestions(row.questions))
    await this.save(id, rid, guest.id, answers, caller, await this.fullName(caller, trip))
    await recordChange(this.prisma, id, caller, {
      what: 'request',
      action: 'answered_for',
      title: row.title,
      name: fullName(guest),
    })
    return this.forTrip(id, caller)
  }

  /** The answers as one CSV file: a row per guest asked, waiting ones included. Each download is noted in the trip log. */
  async export(id: string, rid: string, caller: Caller): Promise<RequestExport> {
    const trip = await this.paidTrip(id, caller)
    const request = (await this.forTrip(id, caller)).find((r) => r.id === rid)
    if (!request) throw new NotFoundException('Request not found')
    if (request.answersDeletedAt)
      throw new BadRequestException('Its answers were deleted after the trip')
    const header = ['Guest', 'Answered', ...request.questions.map((q) => q.label), 'Answered by']
    const lines = request.guests.map((g) => [
      g.guestName,
      g.answer ? day(tripToday(trip.timeZone, new Date(g.answer.updatedAt))) : 'Not yet',
      ...request.questions.map((q) => {
        const v = g.answer?.answers[q.id] ?? ''
        return q.kind === 'datetime' ? whenText(v) : v
      }),
      g.answer?.answeredByName ?? (g.answer ? g.guestName : ''),
    ])
    const csv = [header, ...lines].map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n'
    await recordChange(this.prisma, id, caller, {
      what: 'request',
      action: 'downloaded',
      title: request.title,
    })
    const slug = (s: string) =>
      s
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'answers'
    return { filename: `${slug(trip.name)}-${slug(request.title)}.csv`, csv }
  }

  // ── The guest's trip page ────────────────────────────────────────────────────

  /** The requests asking the signed-in caller or a traveler they look after, open ones first, with their answers. */
  async mine(slug: string, caller: Caller): Promise<MyRequest[]> {
    const trip = await this.published(slug)
    // Without the paid feature, guests see no requests (owner's decision, 2026-11-30).
    if (!(await this.memberships.tripHas(trip.id, 'guest_requests'))) return []
    const [guests, rows] = await Promise.all([
      this.myGuests(trip.id, caller),
      this.prisma.guestRequest.findMany({
        // A scheduled request isn't shown before its day.
        where: { tripId: trip.id, answersDeletedAt: null, status: { not: 'scheduled' } },
        orderBy: { createdAt: 'desc' },
      }),
    ])
    if (guests.length === 0) return []
    const answers = await this.prisma.guestRequestAnswer.findMany({
      where: { tripId: trip.id, guestId: { in: guests.map((g) => g.id) } },
    })
    const out: MyRequest[] = []
    for (const r of rows) {
      const travelers = guests.filter((g) => asks(g, r.audience as RequestAudience))
      if (travelers.length === 0) continue
      out.push({
        id: r.id,
        title: r.title,
        note: r.note,
        dueDate: r.dueDate,
        questions: storedQuestions(r.questions),
        status: r.status as RequestStatus,
        fromName: r.createdByName,
        deleteOn: deleteOn(trip.endDate),
        travelers: travelers.map((g) => {
          const a = answers.find((x) => x.requestId === r.id && x.guestId === g.id)
          return {
            guestId: g.id,
            name: fullName(g),
            you: g.userId === caller.userId,
            answers: a ? this.open(a.answers, r.id, g.id) : null,
            updatedAt: a?.updatedAt.toISOString() ?? null,
          }
        }),
      })
    }
    return [...out.filter((r) => r.status === 'open'), ...out.filter((r) => r.status !== 'open')]
  }

  /** A guest answers (or changes their answers) for themselves or a traveler they look after, while it's open. */
  async answer(slug: string, rid: string, raw: unknown, caller: Caller): Promise<MyRequest[]> {
    const trip = await this.published(slug)
    const row = await this.prisma.guestRequest.findFirst({ where: { id: rid, tripId: trip.id } })
    if (
      !row ||
      row.answersDeletedAt ||
      !(await this.memberships.tripHas(trip.id, 'guest_requests'))
    )
      throw new NotFoundException('Request not found')
    if (row.status !== 'open')
      throw new BadRequestException('This request is closed, so answers can’t change')
    const guestId = (raw as { guestId?: unknown } | null)?.guestId
    const guest = (await this.myGuests(trip.id, caller)).find((g) => g.id === guestId)
    if (!guest || !asks(guest, row.audience as RequestAudience))
      throw new ForbiddenException('You can only answer for yourself or a traveler you signed up')
    const answers = parseAnswers(raw, storedQuestions(row.questions))
    const me = await this.clerk.contact(caller.userId)
    await this.save(trip.id, rid, guest.id, answers, caller, me.name || fullName(guest))
    return this.mine(slug, caller)
  }

  // ── The hourly run ───────────────────────────────────────────────────────────

  /**
   * Sends every scheduled request whose morning has come: it opens (guests see it on their trip page) and each guest it
   * asks is emailed, as when sent by hand. Marked open before the emails, so a second run never sends it twice. A
   * deleted trip's requests wait (and go if it's restored). Returns how many went.
   */
  async sendScheduled(now = new Date()): Promise<number> {
    return runAsSystem(async () => {
      const due = (
        await this.prisma.guestRequest.findMany({
          where: { status: 'scheduled', trip: { deletedAt: null } },
          include: { trip: { select: { timeZone: true } } },
        })
      ).filter((r) => r.sendOn && sendDue(r.sendOn, r.trip.timeZone, now))
      let sent = 0
      for (const r of due) {
        // A trip without the paid feature keeps it waiting; it goes on the next run after an owner has it again.
        if (!(await this.memberships.tripHas(r.tripId, 'guest_requests'))) continue
        // As above: one that fails is logged and never stops the others.
        try {
          sent += await this.sendOne(r.id, now)
        } catch (err) {
          this.logger.error(`Sending scheduled request ${r.id} failed: ${err}`)
        }
      }
      if (sent) this.logger.log(`Sent ${sent} scheduled request(s)`)
      return sent
    })
  }

  /** Opens one scheduled request and emails the guests it asks. 1 if it went, 0 if another run took it first. */
  private async sendOne(id: string, now: Date): Promise<number> {
    const { count } = await this.prisma.guestRequest.updateMany({
      where: { id, status: 'scheduled' },
      data: { status: 'open', sendOn: null, createdAt: now },
    })
    if (!count) return 0
    await this.prisma.$executeRaw`SELECT "log_request_run"(${id}, 'sent_on_schedule')`
    // As saved now, in case an organizer changed it after this run read the list.
    const r = await this.prisma.guestRequest.findUniqueOrThrow({ where: { id } })
    const row = await this.prisma.trip.findUniqueOrThrow({
      where: { id: r.tripId },
      include: WITH_GUESTS,
    })
    const to = row.guests.filter((g) => asks(g, r.audience as RequestAudience))
    const input = {
      title: r.title,
      note: r.note,
      dueDate: r.dueDate,
      questions: storedQuestions(r.questions),
    }
    await this.email(
      'request_sent',
      toOrganizerTrip(row, 0),
      to.map((g) => g.id),
      input,
      r.createdByName,
      await this.replyTo(r.createdByUserId)
    )
    return 1
  }

  /**
   * Deletes the answers to every request on a trip that ended ANSWERS_KEPT_DAYS ago or more, closes the request, and
   * notes in the trip log that they were removed. Returns how many requests it cleared.
   */
  async deleteOldAnswers(now = new Date()): Promise<number> {
    const due = await runAsSystem(() =>
      this.prisma.guestRequest.findMany({
        where: { answersDeletedAt: null },
        select: { id: true, tripId: true, trip: { select: { endDate: true, timeZone: true } } },
      })
    )
    let cleared = 0
    for (const r of due) {
      if (deleteOn(r.trip.endDate) > tripToday(r.trip.timeZone, now)) continue
      // One request that fails is logged and tried again next hour; it never stops the others.
      try {
        await runAsSystem(() =>
          this.prisma.$transaction([
            this.prisma.guestRequestAnswer.deleteMany({ where: { requestId: r.id } }),
            // A request still scheduled (its trip ended or was deleted first) is closed without going out.
            this.prisma.guestRequest.update({
              where: { id: r.id },
              data: { answersDeletedAt: now, status: 'closed', closedAt: now, sendOn: null },
            }),
            this.prisma.$executeRaw`SELECT "log_request_run"(${r.id}, 'answers_deleted')`,
          ])
        )
        cleared++
      } catch (err) {
        this.logger.error(`Deleting the answers to request ${r.id} failed: ${err}`)
      }
    }
    if (cleared)
      this.logger.log(`Deleted the answers to ${cleared} request(s), 30 days after their trips`)
    return cleared
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  /**
   * One guest's answers opened. Without a key nothing opens (the whole list fails, saying so); one row that won't open
   * (sealed with another environment's key, or damaged) shows as blank rather than taking the page down.
   */
  private open(sealed: string, requestId: string, guestId: string): RequestAnswers {
    try {
      return openAnswers(sealed, requestId, guestId)
    } catch (err) {
      if (err instanceof HttpException) throw err
      this.logger.warn(`Answers to request ${requestId} for guest ${guestId} would not open`)
      return {}
    }
  }

  private async save(
    tripId: string,
    requestId: string,
    guestId: string,
    answers: RequestAnswers,
    caller: Caller,
    byName: string
  ) {
    const sealed = sealAnswers(answers, requestId, guestId)
    // The database keeps at most SEALED_MAX characters (its check); long answers in some scripts can pass the limits.
    if (sealed.length > SEALED_MAX)
      throw new BadRequestException(
        'These answers are too long to save. Shorten them and try again.'
      )
    await this.prisma.guestRequestAnswer.upsert({
      where: { requestId_guestId: { requestId, guestId } },
      create: {
        tripId,
        requestId,
        guestId,
        answers: sealed,
        answeredByUserId: caller.userId,
        answeredByName: byName,
      },
      update: {
        answers: sealed,
        answeredByUserId: caller.userId,
        answeredByName: byName,
        updatedAt: new Date(),
      },
    })
  }

  /** The guests a request for `audience` asks now. */
  private async asked(tripId: string, audience: RequestAudience) {
    const guests = await this.prisma.guest.findMany({
      where: { tripId },
      select: GUEST_FIELDS,
      orderBy: { createdAt: 'asc' },
    })
    return guests.filter((g) => asks(g, audience))
  }

  /** Emails each of these guests about the request. Logged, never thrown: the request is saved either way. */
  private async email(
    kind: 'request_sent' | 'request_reminder',
    trip: OrganizerTrip,
    guestIds: string[],
    input: Pick<RequestInput, 'title' | 'note' | 'dueDate' | 'questions'>,
    from: string,
    replyTo: string | undefined
  ) {
    const request = {
      from,
      title: input.title,
      note: input.note,
      dueDate: day(input.dueDate).replace(/, \d{4}$/, ''),
      questionCount: input.questions.length,
    }
    for (const g of trip.guests.filter((x) => guestIds.includes(x.id))) {
      if (!g.email) continue
      await this.emails.sendToGuest(
        kind,
        { trip: { ...trip, rooms: [] }, me: g },
        {
          email: g.email,
          phone: g.phone,
          paymentMethods: trip.paymentMethods,
          paymentInstructions: trip.paymentInstructions,
          replyTo,
        },
        webUrl(),
        { request }
      )
    }
  }

  /** Where guests' replies to a request's emails go: the organizer who sent it (or is reminding them). */
  private async replyTo(userId: string): Promise<string | undefined> {
    return (await this.clerk.contact(userId)).email || undefined
  }

  /** Whether the request waits for its `sendOn` day: a day still to come on the trip's clock. Today means now. */
  private later(input: RequestInput, trip: OrganizerTrip, saved: string | null = null): boolean {
    const today = tripToday(trip.timeZone)
    if (!input.sendOn) {
      if (input.dueDate < today)
        throw new BadRequestException('Pick today or a later date to answer by')
      return false
    }
    // A scheduled request kept on its day stays scheduled that morning: the hourly run sends it.
    if (saved && input.sendOn === saved && saved === today) return true
    if (input.sendOn < today) throw new BadRequestException('Pick today or a later day to send it')
    if (input.sendOn >= deleteOn(trip.endDate))
      throw new BadRequestException(
        'Pick a day before its answers are deleted, 30 days after the trip'
      )
    return input.sendOn > today
  }

  /** The caller's own guest row on the trip and the travelers they look after, in the order they joined. */
  private myGuests(tripId: string, caller: Caller): Promise<GuestRow[]> {
    return this.prisma.guest.findMany({
      where: { tripId, OR: [{ userId: caller.userId }, { managedByUserId: caller.userId }] },
      select: GUEST_FIELDS,
      orderBy: { createdAt: 'asc' },
    })
  }

  private async find(tripId: string, rid: string) {
    const row = await this.prisma.guestRequest.findFirst({
      where: { id: rid, tripId },
      include: { answers: { select: { guestId: true } } },
    })
    if (!row) throw new NotFoundException('Request not found')
    return row
  }

  private async firstName(caller: Caller, trip: OrganizerTrip): Promise<string> {
    return (
      (await this.clerk.contact(caller.userId)).name.split(' ')[0] ||
      trip.organizerName ||
      'The organizer'
    )
  }

  private async fullName(caller: Caller, trip: OrganizerTrip): Promise<string> {
    return (await this.clerk.contact(caller.userId)).name || trip.organizerName || 'An organizer'
  }

  /** A published trip by its link, read as its public page, or not found. */
  private async published(slug: string) {
    const trip = await runAsPublic(() =>
      this.prisma.trip.findUnique({
        where: { slug },
        select: { id: true, published: true, endDate: true, deletedAt: true },
      })
    )
    if (!trip?.published || trip.deletedAt) throw new NotFoundException('Trip not found')
    return trip
  }
}
