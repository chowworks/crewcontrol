-- Import people into Your people (owner's decision, 2026-12-18): an organizer uploads a small list (up to 200 people)
-- of people who never used Travel HQ, so they can be invited to a trip. Bigger lists are emailed in. Adds a table; no
-- data is changed.
SET lock_timeout = '10s';

-- Someone an organizer imported. It belongs to the organizer, not a trip, so it has no tripId and no trip policy: an
-- organizer reads, adds and removes only their own rows, as with SavedItinerary.
CREATE TABLE "ImportedPerson" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "userId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL DEFAULT '',
    "lastName" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportedPerson_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ImportedPerson_email_check" CHECK ("email" = lower("email") AND length("email") <= 320),
    CONSTRAINT "ImportedPerson_size_check"
      CHECK (length("firstName") <= 80 AND length("lastName") <= 80 AND length("phone") <= 40)
);
CREATE UNIQUE INDEX "ImportedPerson_userId_email_key" ON "ImportedPerson"("userId", "email");

ALTER TABLE "ImportedPerson" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "ImportedPerson" FOR SELECT
  USING ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
CREATE POLICY "tenant_insert" ON "ImportedPerson" FOR INSERT
  WITH CHECK ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
CREATE POLICY "tenant_delete" ON "ImportedPerson" FOR DELETE
  USING ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
