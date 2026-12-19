import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common'
import type { Caller } from '../auth/caller'
import { CurrentCaller, SignedInGuard } from '../auth/signed-in.guard'
import { RateLimiter } from '../core/rate-limit'
import { OrganizerTermsGuard } from '../terms/organizer-terms.guard'
import { parseItineraryEmail, parseItineraryShare, parseSavedItinerary } from '../trips/trip-input'
import { ItinerariesService } from './itineraries.service'

// The caller's own saved itineraries (issue #174): signed in, the Organizer Terms accepted.
@Controller('itineraries')
@UseGuards(SignedInGuard, OrganizerTermsGuard)
export class ItinerariesController {
  constructor(private readonly itineraries: ItinerariesService) {}

  // Each first share emails someone, so few an hour (owner's decision, 2026-12-19).
  private readonly shareLimit = new RateLimiter(
    5,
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

  @Put(':id')
  update(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    return this.itineraries.update(id, parseSavedItinerary(body), caller)
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    await this.itineraries.remove(id, caller)
  }

  @Post(':id/share')
  @HttpCode(204)
  async share(@Param('id') id: string, @Body() body: unknown, @CurrentCaller() caller: Caller) {
    const input = parseItineraryShare(body)
    this.shareLimit.hit(caller.userId)
    await this.itineraries.share(id, input, caller)
  }

  @Post(':id/stop-sharing')
  @HttpCode(204)
  async stopSharing(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCaller() caller: Caller
  ) {
    await this.itineraries.stopSharing(id, parseItineraryEmail(body), caller)
  }

  @Post(':id/own-copy')
  ownCopy(@Param('id') id: string, @CurrentCaller() caller: Caller) {
    return this.itineraries.ownCopy(id, caller)
  }
}
