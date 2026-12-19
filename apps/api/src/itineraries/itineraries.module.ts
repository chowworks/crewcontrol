import { Module } from '@nestjs/common'
import { MessagingModule } from '../messaging/messaging.module'
import { TermsModule } from '../terms/terms.module'
import { ItinerariesController } from './itineraries.controller'
import { ItinerariesService } from './itineraries.service'

@Module({
  imports: [TermsModule, MessagingModule],
  controllers: [ItinerariesController],
  providers: [ItinerariesService],
})
export class ItinerariesModule {}
