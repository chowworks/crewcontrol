-- Itineraries (issue #174; owner's decisions, 2026-12-18). Adds a column and a table; no data is changed.
SET lock_timeout = '10s';

-- A trip's day-by-day plan (TripItinerary): days are numbered from the trip's first day, never dated, so a saved one
-- lines up with any trip. Covered by the Trip policies like the trip's other lists.
ALTER TABLE "Trip" ADD COLUMN "itinerary" JSONB NOT NULL DEFAULT '{"acceptedOnly": false, "days": []}';

-- An itinerary an organizer saved to their own list. It belongs to a person, not a trip, so it has no tripId and no
-- trip policy: a person reads, adds, changes and deletes only their own rows, as with TermsAcceptance.
--
-- Sharing gives the other organizer their own copy (never a live link). Until they open Your itineraries signed in
-- with the email it was shared to, the copy waits under that email with no owner: only trusted work writes or reads
-- such a row, after the API has checked the sharer owns what they share, and it turns it into theirs.
CREATE TABLE "SavedItinerary" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT,
    "title" TEXT NOT NULL,
    "days" JSONB NOT NULL,
    "sharedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedItinerary_pkey" PRIMARY KEY ("id"),
    -- Someone's, or waiting for someone: never both, never neither.
    CONSTRAINT "SavedItinerary_owner_check" CHECK (("userId" IS NULL) <> ("email" IS NULL)),
    CONSTRAINT "SavedItinerary_email_check" CHECK ("email" IS NULL OR "email" = lower("email")),
    CONSTRAINT "SavedItinerary_size_check" CHECK (length("title") <= 80 AND jsonb_typeof("days") = 'array')
);
CREATE INDEX "SavedItinerary_userId_idx" ON "SavedItinerary"("userId");
CREATE INDEX "SavedItinerary_email_idx" ON "SavedItinerary"("email");

ALTER TABLE "SavedItinerary" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "SavedItinerary" FOR SELECT
  USING ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
CREATE POLICY "tenant_insert" ON "SavedItinerary" FOR INSERT
  WITH CHECK ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
CREATE POLICY "tenant_update" ON "SavedItinerary" FOR UPDATE
  USING ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()))
  WITH CHECK ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
CREATE POLICY "tenant_delete" ON "SavedItinerary" FOR DELETE
  USING ("userId" = (SELECT "app_user_id"()) OR (SELECT "app_is_system"()));
