-- Requested Guest Info becomes a paid feature (owner's decision, 2026-11-30): the admin can give it in Manage Memberships.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests']::TEXT[]);
