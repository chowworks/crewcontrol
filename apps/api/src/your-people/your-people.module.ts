import { Module } from '@nestjs/common'
import { MembershipsModule } from '../memberships/memberships.module'
import { MessagingModule } from '../messaging/messaging.module'
import { TermsModule } from '../terms/terms.module'
import { StopInvitesController, YourPeopleController } from './your-people.controller'
import { YourPeopleService } from './your-people.service'

/** Your people (issue #183): one list across the trips an organizer owns, and Invite to a trip. */
@Module({
  imports: [TermsModule, MessagingModule, MembershipsModule],
  controllers: [YourPeopleController, StopInvitesController],
  providers: [YourPeopleService],
})
export class YourPeopleModule {}
