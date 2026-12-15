import { Module } from '@nestjs/common'
import { MembershipsModule } from '../memberships/memberships.module'
import { MessagingModule } from '../messaging/messaging.module'
import { TermsModule } from '../terms/terms.module'
import { TripsModule } from '../trips/trips.module'
import { JoinController, MeController, PublicGiftsController } from './join.controller'
import { BadgeService } from './badge.service'
import { GiftNotesService } from './gift-notes.service'
import { JoinService } from './join.service'

@Module({
  imports: [TripsModule, TermsModule, MessagingModule, MembershipsModule],
  controllers: [JoinController, MeController, PublicGiftsController],
  providers: [JoinService, GiftNotesService, BadgeService],
})
export class JoinModule {}
