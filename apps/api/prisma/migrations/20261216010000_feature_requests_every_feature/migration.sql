-- Asking for early access to a paid feature (OrganizerRequest kind 'feature_access') was only allowed for the first two
-- features, so asking for any later one (room planner, questionnaire, gifts, Home Screen badge) failed. The list now
-- matches PAID_FEATURES (packages/types), and tenant-rls.spec checks it stays so, as it does Membership_features_check.
SET lock_timeout = '10s';

ALTER TABLE "OrganizerRequest" DROP CONSTRAINT "OrganizerRequest_feature_check";
ALTER TABLE "OrganizerRequest" ADD CONSTRAINT "OrganizerRequest_feature_check"
  CHECK (("kind" = 'feature_access') = ("feature" IS NOT NULL)
    AND ("feature" IS NULL OR "feature" IN ('organizer_link', 'custom_domain', 'room_planner', 'guest_requests',
      'gifts', 'home_screen_badge')));
