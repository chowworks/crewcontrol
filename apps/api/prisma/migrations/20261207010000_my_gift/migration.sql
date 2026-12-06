-- The gift a signed-in guest claimed on a trip (issue #147): who it was for and from, the occasion and the giver's note,
-- so the person it's for can make their gift video from their trip page once the gift link is used up. Only their own:
-- the gift claimed by one of the caller's own guest rows. Adds a function only.
CREATE FUNCTION "my_gift"(trip TEXT)
RETURNS TABLE ("id" TEXT, "name" TEXT, "giverName" TEXT, "occasion" TEXT, "note" TEXT, "notesOn" BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i."id", i."name", i."giverName", i."occasion", i."note", i."notesOn"
    FROM "GuestInvite" i
   WHERE i."tripId" = trip AND i."gift" AND i."cancelledAt" IS NULL AND i."claimedAt" IS NOT NULL
     AND i."guestId" = ANY ("app_guest_ids"())
   ORDER BY i."claimedAt" DESC
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION "my_gift"(TEXT) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cc_app') THEN
    GRANT EXECUTE ON FUNCTION "my_gift"(TEXT) TO cc_app;
  END IF;
END $$;
