-- Itinerary sharing options (issue #174; owner's decisions, 2026-12-19). Adds columns; no data is changed.
SET lock_timeout = '10s';

-- Who shared a copy, from which itinerary and to which email, kept after it is claimed: the sharer stops sharing a
-- managed copy by these, and sharing the same itinerary with the same email again sends no second email. Only trusted
-- work reads them across people; the row's own policies are unchanged (its owner, or trusted work).
ALTER TABLE "SavedItinerary" ADD COLUMN "sharedById" TEXT;
ALTER TABLE "SavedItinerary" ADD COLUMN "sharedFromId" TEXT;
ALTER TABLE "SavedItinerary" ADD COLUMN "sharedTo" TEXT;
-- A managed copy holds no days of its own: they are read from the itinerary it came from, so it follows the sharer's
-- changes, and it goes when they delete that itinerary or stop sharing.
ALTER TABLE "SavedItinerary" ADD COLUMN "managed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SavedItinerary" ADD CONSTRAINT "SavedItinerary_managed_check"
  CHECK (NOT "managed" OR ("sharedFromId" IS NOT NULL AND "sharedById" IS NOT NULL));
CREATE INDEX "SavedItinerary_sharedFromId_idx" ON "SavedItinerary"("sharedFromId");
