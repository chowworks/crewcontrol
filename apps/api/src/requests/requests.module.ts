import { Module } from '@nestjs/common'
import { MessagingModule } from '../messaging/messaging.module'
import { TermsModule } from '../terms/terms.module'
import { TripsModule } from '../trips/trips.module'
import { MyRequestsController, RequestsController } from './requests.controller'
import { RequestsService } from './requests.service'

@Module({
  imports: [TripsModule, MessagingModule, TermsModule],
  controllers: [RequestsController, MyRequestsController],
  providers: [RequestsService],
})
export class RequestsModule {}
