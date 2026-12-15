-- The Home Screen badge (owner's ask, 2026-12-15): a phone that added Travel HQ to its Home Screen and turned on the
-- badge signs up for web push, one row per phone. Every five minutes the API counts what needs each person (the red
-- count on the account menu) and, when it went up since that phone last saw it, pushes the new count with a
-- notification (iPhones allow no silent push). "badge" is the count that phone last showed, from a push or from opening
-- the app.
--
-- Not trip data, so no tripId and no trip policy. The address and keys are the browser's own push channel for this
-- phone: anyone holding them could send it notifications, so only trusted work reads or writes a row (the API acts for
-- the signed-in person when they turn the badge on or off).
SET lock_timeout = '10s';

CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "badge" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PushSubscription_endpoint_check" CHECK (length("endpoint") <= 1000 AND "endpoint" LIKE 'https://%'),
    CONSTRAINT "PushSubscription_keys_check" CHECK (length("p256dh") <= 200 AND length("auth") <= 100),
    CONSTRAINT "PushSubscription_badge_check" CHECK ("badge" >= 0)
);
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

ALTER TABLE "PushSubscription" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "PushSubscription" FOR SELECT USING ((SELECT "app_is_system"()));
CREATE POLICY "tenant_insert" ON "PushSubscription" FOR INSERT WITH CHECK ((SELECT "app_is_system"()));
CREATE POLICY "tenant_update" ON "PushSubscription" FOR UPDATE
  USING ((SELECT "app_is_system"())) WITH CHECK ((SELECT "app_is_system"()));
CREATE POLICY "tenant_delete" ON "PushSubscription" FOR DELETE USING ((SELECT "app_is_system"()));

-- The badge is a paid feature (owner's decision, 2026-12-15): the admin can give it in Manage Memberships.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests', 'gifts',
    'home_screen_badge']::TEXT[]);
