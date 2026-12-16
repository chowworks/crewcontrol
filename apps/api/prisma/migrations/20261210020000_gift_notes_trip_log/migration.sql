-- Gift notes in the trip log (owner's decision, 2026-12-10): a line when someone writes a note for the person a gift is
-- for, and when a note is deleted, by its author or by an owner, with the note's words. Guests write notes and can't
-- call log_trip_change, so the database writes the line itself. A note deleted with its trip, gift or guest (gone by
-- the time this runs) gets no line: the trip log already says what happened to those.
SET lock_timeout = '10s';

CREATE FUNCTION "gift_note_log"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  note "GiftNote";
  for_name TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    note := OLD;
    IF NOT EXISTS (SELECT 1 FROM "Trip" t WHERE t."id" = note."tripId")
       OR NOT EXISTS (SELECT 1 FROM "GuestInvite" i WHERE i."id" = note."inviteId")
       OR (note."guestId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "Guest" g WHERE g."id" = note."guestId")) THEN
      RETURN NULL;
    END IF;
  ELSE
    note := NEW;
  END IF;
  SELECT i."name" INTO for_name FROM "GuestInvite" i WHERE i."id" = note."inviteId";
  INSERT INTO "TripLog" ("tripId", "kind", "actorUserId", "details", "byAdmin")
  VALUES (
    note."tripId", 'change',
    CASE WHEN TG_OP = 'INSERT' THEN note."authorUserId" ELSE "app_user_id"() END,
    jsonb_build_object(
      'what', 'gift_note',
      'action', CASE WHEN TG_OP = 'INSERT' THEN 'wrote' ELSE 'deleted' END,
      'author', note."authorName",
      'own', TG_OP = 'INSERT' OR "app_user_id"() IS NOT DISTINCT FROM note."authorUserId",
      'for', COALESCE(for_name, ''),
      'text', note."body"
    ),
    "app_is_admin"()
  );
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION "gift_note_log"() FROM PUBLIC;

CREATE TRIGGER "GiftNote_log" AFTER INSERT OR DELETE ON "GiftNote"
  FOR EACH ROW EXECUTE FUNCTION "gift_note_log"();

-- The notes already written, each at the time it was written. Notes deleted before today left nothing to show.
INSERT INTO "TripLog" ("tripId", "at", "kind", "actorUserId", "details")
SELECT n."tripId", n."createdAt", 'change', n."authorUserId",
       jsonb_build_object('what', 'gift_note', 'action', 'wrote', 'author', n."authorName", 'own', true,
                          'for', i."name", 'text', n."body")
  FROM "GiftNote" n JOIN "GuestInvite" i ON i."id" = n."inviteId";
