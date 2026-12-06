-- Notes for a gifted guest, and gifting as a paid feature (owner's decisions, 2026-12-06): when a trip has a gift,
-- the guests accepted on it leave notes for the person it's for. Everyone accepted on the trip reads them, the gifted person included once they claim
-- it; before that they read them on their gift link. The giver can turn notes off when they give the gift. Owners
-- remove any note and authors their own. Nothing is emailed.
SET lock_timeout = '10s';

-- On by default, and for the gifts already given.
ALTER TABLE "GuestInvite" ADD COLUMN "notesOn" BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX "GuestInvite_id_tripId_key" ON "GuestInvite"("id", "tripId");

-- Who wrote it is the guest row they wrote as, with their name as it showed ("Jordan P.").
CREATE TABLE "GiftNote" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "tripId" TEXT NOT NULL,
    "inviteId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GiftNote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GiftNote_body_check" CHECK (length(trim("body")) BETWEEN 1 AND 1000)
);
CREATE INDEX "GiftNote_tripId_idx" ON "GiftNote"("tripId");
CREATE INDEX "GiftNote_inviteId_idx" ON "GiftNote"("inviteId");
ALTER TABLE "GiftNote" ADD CONSTRAINT "GiftNote_tripId_fkey"
  FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GiftNote" ADD CONSTRAINT "GiftNote_inviteId_tripId_fkey"
  FOREIGN KEY ("inviteId", "tripId") REFERENCES "GuestInvite"("id", "tripId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GiftNote" ADD CONSTRAINT "GiftNote_guestId_tripId_fkey"
  FOREIGN KEY ("guestId", "tripId") REFERENCES "Guest"("id", "tripId") ON DELETE CASCADE ON UPDATE CASCADE;

-- The gifts on a trip that take notes, for the trip's members and its accepted guests only: who each is for, the
-- giver and the occasion, and the guest who claimed it. Never the link's secret or email.
CREATE FUNCTION "trip_gift_notes_gifts"(trip TEXT)
RETURNS TABLE ("id" TEXT, "name" TEXT, "giverName" TEXT, "occasion" TEXT, "guestId" TEXT, "createdAt" TIMESTAMP(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i."id", i."name", i."giverName", i."occasion", i."guestId", i."createdAt"
    FROM "GuestInvite" i
   WHERE i."tripId" = trip AND i."gift" AND i."notesOn" AND i."cancelledAt" IS NULL
     AND (trip = ANY ("app_trip_ids"()) OR "app_on_trip"(trip, true))
   ORDER BY i."createdAt"
$$;
REVOKE ALL ON FUNCTION "trip_gift_notes_gifts"(TEXT) FROM PUBLIC;

-- Whether a guest may leave a note on a gift: it takes notes, and it isn't their own gift.
CREATE FUNCTION "gift_takes_note"(invite TEXT, trip TEXT, author TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM "GuestInvite" i
                  WHERE i."id" = invite AND i."tripId" = trip AND i."gift" AND i."notesOn"
                    AND i."cancelledAt" IS NULL AND i."guestId" IS DISTINCT FROM author)
$$;
REVOKE ALL ON FUNCTION "gift_takes_note"(TEXT, TEXT, TEXT) FROM PUBLIC;

-- The notes on a gift link, for whoever holds its secret (the gifted person, before they sign in): who wrote each,
-- what and when. None once the gift is cancelled or its notes are off.
CREATE FUNCTION "gift_notes_by_token"(gift_token TEXT)
RETURNS TABLE ("authorName" TEXT, "body" TEXT, "createdAt" TIMESTAMP(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT n."authorName", n."body", n."createdAt"
    FROM "GiftNote" n JOIN "GuestInvite" i ON i."id" = n."inviteId"
   WHERE i."token" = gift_token AND i."notesOn" AND i."cancelledAt" IS NULL
   ORDER BY n."createdAt"
$$;
REVOKE ALL ON FUNCTION "gift_notes_by_token"(TEXT) FROM PUBLIC;

-- The trip's members and its accepted guests read the notes. An accepted guest writes as their own accepted row on
-- the trip, as themselves, on a gift that takes notes and isn't theirs. Owners remove any note; authors their own.
-- Nobody changes one.
ALTER TABLE "GiftNote" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "GiftNote" FOR SELECT
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]) OR "app_on_trip"("tripId", true)
         OR (SELECT "app_is_system"()));
CREATE POLICY "admin_read" ON "GiftNote" FOR SELECT USING ((SELECT "app_is_admin"()));
CREATE POLICY "tenant_insert" ON "GiftNote" FOR INSERT
  WITH CHECK ("authorUserId" = (SELECT "app_user_id"())
              AND "guestId" = ANY ((SELECT "app_guest_ids"())::TEXT[])
              AND EXISTS (SELECT 1 FROM "Guest" g
                           WHERE g."id" = "GiftNote"."guestId" AND g."tripId" = "GiftNote"."tripId"
                             AND g."status" = 'approved' AND g."userId" = (SELECT "app_user_id"()))
              AND "gift_takes_note"("inviteId", "tripId", "guestId"));
CREATE POLICY "tenant_delete" ON "GiftNote" FOR DELETE
  USING ("tripId" = ANY ((SELECT "app_owned_trip_ids"())::TEXT[]) OR "authorUserId" = (SELECT "app_user_id"()));

-- Gifting a spot becomes a paid feature (owner's decision, 2026-12-06): the admin can give it in Manage Memberships.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests', 'gifts']::TEXT[]);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cc_app') THEN
    GRANT EXECUTE ON FUNCTION "trip_gift_notes_gifts"(TEXT), "gift_takes_note"(TEXT, TEXT, TEXT),
      "gift_notes_by_token"(TEXT) TO cc_app;
  END IF;
END $$;
