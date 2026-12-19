-- Join nudges (issue #176): someone who signs in on a trip's join page with no place on the trip yet gets a row here,
-- so the hourly run can email them to finish joining, 2 days later and a week later, when the trip's joinNudges option
-- (Trip.options JSON) is on. "nudges" counts what went; "fromGift" marks someone who came from a gift link, who is never
-- nudged. Their own "Stop these emails" link is updatesToken. Trusted work only, like OrganizerReminderSend: the API
-- writes the row for the signed-in person when they open the page.
SET lock_timeout = '10s';

CREATE TABLE "JoinStart" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "tripId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fromGift" BOOLEAN NOT NULL DEFAULT false,
    "nudges" INTEGER NOT NULL DEFAULT 0,
    "updatesToken" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "updatesStoppedAt" TIMESTAMP(3),

    CONSTRAINT "JoinStart_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "JoinStart_nudges_check" CHECK ("nudges" BETWEEN 0 AND 2),
    CONSTRAINT "JoinStart_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "JoinStart_tripId_userId_key" ON "JoinStart"("tripId", "userId");
CREATE UNIQUE INDEX "JoinStart_updatesToken_key" ON "JoinStart"("updatesToken");

ALTER TABLE "JoinStart" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "JoinStart" FOR SELECT USING ((SELECT "app_is_system"()));
CREATE POLICY "tenant_insert" ON "JoinStart" FOR INSERT WITH CHECK ((SELECT "app_is_system"()));
CREATE POLICY "tenant_update" ON "JoinStart" FOR UPDATE
  USING ((SELECT "app_is_system"())) WITH CHECK ((SELECT "app_is_system"()));
CREATE POLICY "tenant_delete" ON "JoinStart" FOR DELETE USING ((SELECT "app_is_system"()));
