import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common'
import type { Caller } from '../auth/caller'
import { CurrentCaller, SignedInGuard } from '../auth/signed-in.guard'
import { RateLimiter } from '../core/rate-limit'
import { OrganizerTermsGuard } from '../terms/organizer-terms.guard'
import { parseRequestInput } from './request-input'
import { RequestsService } from './requests.service'

/** Trip Control's requests to guests (issue #18): the trip's organizers send them, read the answers and download them. */
@Controller('trips')
@UseGuards(SignedInGuard, OrganizerTermsGuard)
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get(':id/requests')
  list(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.requests.forTrip(id, caller)
  }

  @Post(':id/requests')
  create(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.requests.create(id, parseRequestInput(body), caller)
  }

  @Put(':id/requests/:rid')
  update(
    @Param('id') id: string,
    @Param('rid') rid: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.requests.update(id, rid, parseRequestInput(body), caller)
  }

  /** Only a scheduled request, before it goes out. */
  @Delete(':id/requests/:rid')
  unschedule(@Param('id') id: string, @Param('rid') rid: string, @CurrentCaller() caller: Caller) {
    return this.requests.unschedule(id, rid, caller)
  }

  @Post(':id/requests/:rid/close')
  close(@Param('id') id: string, @Param('rid') rid: string, @CurrentCaller() caller: Caller) {
    return this.requests.setOpen(id, rid, false, caller)
  }

  @Post(':id/requests/:rid/reopen')
  reopen(@Param('id') id: string, @Param('rid') rid: string, @CurrentCaller() caller: Caller) {
    return this.requests.setOpen(id, rid, true, caller)
  }

  @Post(':id/requests/:rid/remind')
  remind(@Param('id') id: string, @Param('rid') rid: string, @CurrentCaller() caller: Caller) {
    return this.requests.remind(id, rid, caller)
  }

  @Put(':id/requests/:rid/answers/:gid')
  answerFor(
    @Param('id') id: string,
    @Param('rid') rid: string,
    @Param('gid') gid: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    return this.requests.answerFor(id, rid, gid, body, caller)
  }

  // A POST, not a GET: each download is noted in the trip log.
  @Post(':id/requests/:rid/export')
  export(@Param('id') id: string, @Param('rid') rid: string, @CurrentCaller() caller: Caller) {
    return this.requests.export(id, rid, caller)
  }
}

/** The trip page's requests: a signed-in guest reads the ones asking them and answers. */
@Controller('join')
@UseGuards(SignedInGuard)
export class MyRequestsController {
  constructor(private readonly requests: RequestsService) {}

  // Per person and trip, so one account can't churn the table.
  private readonly limit = new RateLimiter(
    30,
    10 * 60 * 1000,
    'Too many changes. Wait a few minutes.'
  )

  @Get(':slug/requests')
  mine(@Param('slug') slug: string, @CurrentCaller() caller: Caller) {
    return this.requests.mine(slug, caller)
  }

  @Put(':slug/requests/:rid')
  answer(
    @Param('slug') slug: string,
    @Param('rid') rid: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    this.limit.hit(`${slug}|${caller.userId}`)
    return this.requests.answer(slug, rid, body, caller)
  }
}
