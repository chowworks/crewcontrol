import { Body, Controller, Delete, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common'
import type { Caller } from '../auth/caller'
import { CurrentCaller, SignedInGuard } from '../auth/signed-in.guard'
import { RateLimiter } from '../core/rate-limit'
import { OrganizerTermsGuard } from '../terms/organizer-terms.guard'
import { parseItineraryShare, parseSavedItinerary } from '../trips/trip-input'
import { ItinerariesService } from './itineraries.service'

// The caller's own saved itineraries (issue #174): signed in, the Organizer Terms accepted.
@Controller('itineraries')
@UseGuards(SignedInGuard, OrganizerTermsGuard)
export class ItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

  private readonly shareLimit = new RateLimiter(
    30,
    60 * 60 * 1000,
    'That’s a lot of sharing for one hour. Try again later.'
  )

  @Get()
  list(@CurrentCaller() caller: Caller) {
    return this.itineraries.list(caller)
  }

  @Post()
  save(@Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.itineraries.save(parseSavedItinerary(body), caller)
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    await this.itineraries.remove(id, caller)
  }

  @Post(':id/share')
  @HttpCode(204)
  async share(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const email = parseItineraryShare(body)
    this.shareLimit.hit(caller.userId)
    await this.itineraries.share(id, email, caller)
  }
}
