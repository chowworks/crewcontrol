import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common'
import type { Caller } from '../auth/caller'
import { CurrentCaller, SignedInGuard } from '../auth/signed-in.guard'
import { RateLimiter } from '../core/rate-limit'
import { OrganizerTermsGuard } from '../terms/organizer-terms.guard'
import {
  MAX_IMPORTED_PEOPLE,
  type ImportedPersonInput,
  type PeopleInviteInput,
} from '../trips/trip-types'
import { MAX_INVITES_AT_ONCE, YourPeopleService } from './your-people.service'

/** The body of Invite to a trip: a trip and the people ticked, by email. */
export function parsePeopleInvite(body: unknown): PeopleInviteInput {
  const b = (body ?? {}) as { tripId?: unknown; emails?: unknown }
  if (typeof b.tripId !== 'string' || !b.tripId) throw new BadRequestException('Pick a trip.')
  if (!Array.isArray(b.emails) || b.emails.length === 0)
    throw new BadRequestException('Tick at least one person.')
  if (b.emails.length > MAX_INVITES_AT_ONCE)
    throw new BadRequestException(
      `Invite up to ${MAX_INVITES_AT_ONCE} people at a time. Untick some, then send the rest next.`
    )
  if (!b.emails.every((e) => typeof e === 'string' && e.length <= 320))
    throw new BadRequestException('Each person is an email.')
  return { tripId: b.tripId, emails: b.emails as string[] }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The body of Import people: rows the page read from a pasted or uploaded list, each with a real email. */
export function parseImportRows(body: unknown): ImportedPersonInput[] {
  const rows = (body as { people?: unknown } | null)?.people
  if (!Array.isArray(rows) || rows.length === 0)
    throw new BadRequestException('Add at least one person.')
  if (rows.length > MAX_IMPORTED_PEOPLE)
    throw new BadRequestException(
      `You can import ${MAX_IMPORTED_PEOPLE} people in all. For a bigger list, tap Request an import.`
    )
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  return rows.map((r: Record<string, unknown> | null, i) => {
    const email = text(r?.email, 320).toLowerCase()
    if (!EMAIL.test(email)) throw new BadRequestException(`Row ${i + 1} needs a real email.`)
    return {
      firstName: text(r?.firstName, 80),
      lastName: text(r?.lastName, 80),
      email,
      phone: text(r?.phone, 40),
    }
  })
}

// Your people (issue #183): signed in, the Organizer Terms accepted; the paid feature is checked in the service.
@Controller('your-people')
@UseGuards(SignedInGuard, OrganizerTermsGuard)
export class YourPeopleController {
  constructor(private readonly people: YourPeopleService) {}

  // Each invite emails up to 100 people, so few an hour.
  private readonly inviteLimit = new RateLimiter(
    5,
    60 * 60 * 1000,
    'That’s a lot of invites for one hour. Try again later.'
  )

  @Get()
  view(@CurrentCaller() caller: Caller) {
    return this.people.view(caller)
  }

  @Post('invite')
  async invite(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parsePeopleInvite(body)
    // Counted only once a send goes ahead, so a refused one doesn't use up the hour.
    this.inviteLimit.check(caller.userId)
    const result = await this.people.invite(input, caller)
    this.inviteLimit.hit(caller.userId)
    return result
  }

  // A small list at a time; a bigger one is emailed in (Request an import).
  private readonly importLimit = new RateLimiter(
    10,
    60 * 60 * 1000,
    'That’s a lot of imports for one hour. Try again later.'
  )

  @Post('import')
  async import(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    const rows = parseImportRows(body)
    this.importLimit.check(caller.userId)
    const result = await this.people.importPeople(rows, caller)
    this.importLimit.hit(caller.userId)
    return result
  }

  @Delete('imported/:email')
  async removeImported(@Param('email') email: string, @CurrentCaller() caller: Caller) {
    await this.people.removeImported(email, caller)
    return { ok: true }
  }
}

/**
 * The link in each invite ("Stop invites from Nia"). No sign-in: the link's secret names the person and the organizer.
 * Opening it changes nothing (mail scanners open links); the page's button does.
 */
@Controller('public/stop-invites')
export class StopInvitesController {
  constructor(private readonly people: YourPeopleService) {}

  @Get(':token')
  view(@Param('token') token: string) {
    return this.people.stopView(token)
  }

  @Post(':token')
  set(@Param('token') token: string, @Body() body: unknown) {
    const stopped = (body as { stopped?: unknown } | null)?.stopped
    if (typeof stopped !== 'boolean') throw new BadRequestException('stopped must be true or false')
    return this.people.setStopped(token, stopped)
  }
}
