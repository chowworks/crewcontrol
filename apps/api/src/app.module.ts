import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { AlertsModule } from './alerts/alerts.module'
import { AnnouncementsModule } from './announcements/announcements.module'
import { ChangesModule } from './changes/changes.module'
import { RequestsModule } from './requests/requests.module'
import { QuestionsModule } from './questions/questions.module'
import { InterestModule } from './interest/interest.module'
import { ItinerariesModule } from './itineraries/itineraries.module'
import { YourPeopleModule } from './your-people/your-people.module'
import { AuthModule } from './auth/auth.module'
import { ContactModule } from './contact/contact.module'
import { TenantMiddleware } from './core/tenant.middleware'
import { HealthModule } from './health/health.module'
import { HelpModule } from './help/help.module'
import { JoinModule } from './join/join.module'
import { MembershipsModule } from './memberships/memberships.module'
import { MessagingModule } from './messaging/messaging.module'
import { PhotosModule } from './photos/photos.module'
import { PrismaModule } from './prisma/prisma.module'
import { ReceiptsModule } from './receipts/receipts.module'
import { RemindersModule } from './reminders/reminders.module'
import { TermsModule } from './terms/terms.module'
import { TripsModule } from './trips/trips.module'

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    HealthModule,
    TripsModule,
    JoinModule,
    PhotosModule,
    ContactModule,
    TermsModule,
    MessagingModule,
    RemindersModule,
    ReceiptsModule,
    AnnouncementsModule,
    QuestionsModule,
    ChangesModule,
    RequestsModule,
    InterestModule,
    ItinerariesModule,
    YourPeopleModule,
    AlertsModule,
    HelpModule,
    MembershipsModule,
  ],
})
export class AppModule implements NestModule {
  // Every request starts with an empty tenant context (docs/tenant-isolation.md).
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantMiddleware).forRoutes('*')
  }
}
