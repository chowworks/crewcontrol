-- Imported people count toward the limit for good (owner's decision, 2026-12-19): an organizer imports 50 people in
-- all, and removing someone doesn't make room for more. A removed row stays, email only, with "removedAt" set, and
-- only trusted work changes or deletes a row, so an organizer can't rewrite one into someone new. Adds a column and
-- changes policies; no data is changed.
SET lock_timeout = '10s';

ALTER TABLE "ImportedPerson" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);

DROP POLICY IF EXISTS "tenant_delete" ON "ImportedPerson";
CREATE POLICY "tenant_delete" ON "ImportedPerson" FOR DELETE
  USING ((SELECT "app_is_system"()));
DROP POLICY IF EXISTS "tenant_update" ON "ImportedPerson";
CREATE POLICY "tenant_update" ON "ImportedPerson" FOR UPDATE
  USING ((SELECT "app_is_system"())) WITH CHECK ((SELECT "app_is_system"()));

-- Every paid feature again, since add-ons (#14) and Your people (#183) were built side by side.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests', 'gifts',
    'home_screen_badge', 'organizer_dates', 'split_payments', 'add_ons', 'your_people']::TEXT[]);

ALTER TABLE "OrganizerRequest" DROP CONSTRAINT "OrganizerRequest_feature_check";
ALTER TABLE "OrganizerRequest" ADD CONSTRAINT "OrganizerRequest_feature_check"
  CHECK (("kind" = 'feature_access') = ("feature" IS NOT NULL)
    AND ("feature" IS NULL OR "feature" IN ('organizer_link', 'custom_domain', 'room_planner', 'guest_requests',
      'gifts', 'home_screen_badge', 'organizer_dates', 'split_payments', 'add_ons', 'your_people')));
