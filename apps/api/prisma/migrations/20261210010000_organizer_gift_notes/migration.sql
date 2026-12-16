-- Organizers leave gift notes too (owner's decision, 2026-12-10): a trip's owners and organizers write a note for the
-- person a gift is for even when they aren't going themselves. Such a note has no guest row behind it; it is theirs by
-- their sign-in. Nothing is rewritten or deleted.
SET lock_timeout = '10s';

ALTER TABLE "GiftNote" ALTER COLUMN "guestId" DROP NOT NULL;

-- Whether a trip's member may leave a note on a gift as themselves: they own or organize the trip, the gift takes
-- notes, and it wasn't claimed by them.
CREATE FUNCTION "gift_takes_member_note"(invite TEXT, trip TEXT, author TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM "TripMember" m WHERE m."tripId" = trip AND m."userId" = author)
     AND EXISTS (SELECT 1 FROM "GuestInvite" i
                  LEFT JOIN "Guest" g ON g."id" = i."guestId"
                  WHERE i."id" = invite AND i."tripId" = trip AND i."gift" AND i."notesOn"
                    AND i."cancelledAt" IS NULL AND g."userId" IS DISTINCT FROM author)
$$;
REVOKE ALL ON FUNCTION "gift_takes_member_note"(TEXT, TEXT, TEXT) FROM PUBLIC;

-- An accepted guest writes as their own accepted row, as before; a member with no guest row writes as themselves.
DROP POLICY "tenant_insert" ON "GiftNote";
CREATE POLICY "tenant_insert" ON "GiftNote" FOR INSERT
  WITH CHECK ("authorUserId" = (SELECT "app_user_id"())
              AND (("guestId" = ANY ((SELECT "app_guest_ids"())::TEXT[])
                    AND EXISTS (SELECT 1 FROM "Guest" g
                                 WHERE g."id" = "GiftNote"."guestId" AND g."tripId" = "GiftNote"."tripId"
                                   AND g."status" = 'approved' AND g."userId" = (SELECT "app_user_id"()))
                    AND "gift_takes_note"("inviteId", "tripId", "guestId"))
                OR ("guestId" IS NULL
                    AND "gift_takes_member_note"("inviteId", "tripId", "authorUserId"))));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cc_app') THEN
    GRANT EXECUTE ON FUNCTION "gift_takes_member_note"(TEXT, TEXT, TEXT) TO cc_app;
  END IF;
END $$;
