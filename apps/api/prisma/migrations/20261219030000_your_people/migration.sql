-- Your people (issue #183; owner's decisions, 2026-12-18): one list of the people on the trips an organizer owns, and
-- Invite to a trip. Adds a table and a paid feature; no data is changed.
SET lock_timeout = '10s';

-- One row per organizer and email they invited from Your people: the secret in that person's "Stop invites" link,
-- the trips they were invited to (so nobody is invited to the same trip twice) and when they stopped invites from
-- this organizer. It belongs to the organizer, not a trip, so it has no tripId and no trip policy. The organizer reads
-- their own rows; only trusted work writes them, after the API has checked the email is on a trip the organizer owns,
-- so an organizer can never undo someone's "Stop invites".
CREATE TABLE "InviteContact" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "token" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "invitedTripIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "lastInvitedAt" TIMESTAMP(3),
    "stoppedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InviteContact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InviteContact_email_check" CHECK ("email" = lower("email"))
);
CREATE UNIQUE INDEX "InviteContact_userId_email_key" ON "InviteContact"("userId", "email");
CREATE UNIQUE INDEX "InviteContact_token_key" ON "InviteContact"("token");

ALTER TABLE "InviteContact" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "InviteContact" FOR SELECT
  USING ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
CREATE POLICY "tenant_insert" ON "InviteContact" FOR INSERT WITH CHECK ((SELECT "app_is_system"()));
CREATE POLICY "tenant_update" ON "InviteContact" FOR UPDATE
  USING ((SELECT "app_is_system"())) WITH CHECK ((SELECT "app_is_system"()));
CREATE POLICY "tenant_delete" ON "InviteContact" FOR DELETE USING ((SELECT "app_is_system"()));

-- The paid feature, so the admin can give it in Manage Memberships and organizers can ask for it.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests', 'gifts',
    'home_screen_badge', 'organizer_dates', 'split_payments', 'add_ons', 'your_people']::TEXT[]);

ALTER TABLE "OrganizerRequest" DROP CONSTRAINT "OrganizerRequest_feature_check";
ALTER TABLE "OrganizerRequest" ADD CONSTRAINT "OrganizerRequest_feature_check"
  CHECK (("kind" = 'feature_access') = ("feature" IS NOT NULL)
    AND ("feature" IS NULL OR "feature" IN ('organizer_link', 'custom_domain', 'room_planner', 'guest_requests',
      'gifts', 'home_screen_badge', 'organizer_dates', 'split_payments', 'add_ons', 'your_people')));
