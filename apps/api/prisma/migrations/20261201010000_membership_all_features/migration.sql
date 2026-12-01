-- Choosing every feature, or every feature in a group, sticks (owner's decision, 2026-12-01): a feature added to the
-- list later is on for that person too. Existing members are left as they are; saving them again sets these.
ALTER TABLE "Membership" ADD COLUMN "allFeatures" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Membership" ADD COLUMN "allOf" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
