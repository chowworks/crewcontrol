-- Key dates only organizers see (issue #117, a paid feature): a key date ticked "Only organizers" stays off the trip
-- page and guests' join pages, and its reminder goes to the trip's owners and organizers instead of guests. The
-- tick lives on the date in Trip.keyDates (JSON); this table records each of those reminders once per trip, written
-- before it's sent, so two runs never send it twice. Trusted work only, like ActionAlert.
SET lock_timeout = '10s';

CREATE TABLE "OrganizerReminderSend" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "tripId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizerReminderSend_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrganizerReminderSend_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "OrganizerReminderSend_tripId_key_key" ON "OrganizerReminderSend"("tripId", "key");

ALTER TABLE "OrganizerReminderSend" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "OrganizerReminderSend" FOR SELECT USING ((SELECT "app_is_system"()));
CREATE POLICY "tenant_insert" ON "OrganizerReminderSend" FOR INSERT WITH CHECK ((SELECT "app_is_system"()));
CREATE POLICY "tenant_delete" ON "OrganizerReminderSend" FOR DELETE USING ((SELECT "app_is_system"()));

-- The new paid feature, so the admin can give it in Manage Memberships and organizers can ask for it.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests', 'gifts',
    'home_screen_badge', 'organizer_dates']::TEXT[]);

ALTER TABLE "OrganizerRequest" DROP CONSTRAINT "OrganizerRequest_feature_check";
ALTER TABLE "OrganizerRequest" ADD CONSTRAINT "OrganizerRequest_feature_check"
  CHECK (("kind" = 'feature_access') = ("feature" IS NOT NULL)
    AND ("feature" IS NULL OR "feature" IN ('organizer_link', 'custom_domain', 'room_planner', 'guest_requests',
      'gifts', 'home_screen_badge', 'organizer_dates')));
