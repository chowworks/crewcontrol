-- Some payments paid a different way (a paid feature): a trip can send some payments to someone else, like the
-- resort. Who gets each payment lives on the trip's ways to pay (Trip.paymentMethods, JSON), so only the lists of
-- paid features change, so the admin can give it in Manage Memberships and organizers can ask for it.
SET lock_timeout = '10s';

ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests', 'gifts',
    'home_screen_badge', 'organizer_dates', 'split_payments']::TEXT[]);

ALTER TABLE "OrganizerRequest" DROP CONSTRAINT "OrganizerRequest_feature_check";
ALTER TABLE "OrganizerRequest" ADD CONSTRAINT "OrganizerRequest_feature_check"
  CHECK (("kind" = 'feature_access') = ("feature" IS NOT NULL)
    AND ("feature" IS NULL OR "feature" IN ('organizer_link', 'custom_domain', 'room_planner', 'guest_requests',
      'gifts', 'home_screen_badge', 'organizer_dates', 'split_payments')));
