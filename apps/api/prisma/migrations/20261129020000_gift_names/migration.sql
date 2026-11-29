-- Gifted guests by name (owner's decision, 2026-11-29). Someone a gift link holds a spot for is going, so the trip
-- page lists them with the accepted guests, and the floor plan shows them on the bed the organizer put them on.
SET lock_timeout = '10s';

-- The names on a published trip's open gift links (not claimed, not cancelled), for its page, only when the organizer
-- shows guests' names. Nothing else about a gift: never its link, note, email or giver.
CREATE FUNCTION "public_gift_names"(trip_id TEXT)
RETURNS TABLE ("name" TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i."name"
    FROM "GuestInvite" i JOIN "Trip" t ON t."id" = i."tripId"
   WHERE i."tripId" = trip_id AND i."claimedAt" IS NULL AND i."cancelledAt" IS NULL
     AND t."published" AND t."deletedAt" IS NULL AND t."showGuestNames"
   ORDER BY i."createdAt"
$$;
REVOKE ALL ON FUNCTION "public_gift_names"(TEXT) FROM PUBLIC;

-- As before (20261121030000_shared_room_plan), with the trip's gifts: each one's name and, once claimed, its guest, so
-- a bed the organizer gave a gift shows that person, and becomes theirs when they claim it. Cancelled gifts are left
-- out (their bed reads as taken). The return type changes, so it is dropped and made again.
DROP FUNCTION "guest_room_plan"(TEXT);
CREATE FUNCTION "guest_room_plan"(trip_id TEXT)
RETURNS TABLE ("shared" JSONB, "sharedAt" TIMESTAMP(3), "accepted" JSONB, "gifts" JSONB)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p."shared", p."sharedAt",
         (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'id', g."id", 'firstName', g."firstName", 'lastName', g."lastName")), '[]'::jsonb)
            FROM "Guest" g WHERE g."tripId" = trip_id AND g."status" = 'approved'),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object(
                   'id', i."id", 'name', i."name", 'guestId', i."guestId")), '[]'::jsonb)
            FROM "GuestInvite" i WHERE i."tripId" = trip_id AND i."cancelledAt" IS NULL)
    FROM "RoomPlan" p
   WHERE p."tripId" = trip_id AND p."shared" IS NOT NULL
     AND "app_user_id"() IS NOT NULL
     AND EXISTS (SELECT 1 FROM "Guest" me
                  WHERE me."tripId" = trip_id AND me."status" = 'approved'
                    AND (me."userId" = "app_user_id"() OR me."managedByUserId" = "app_user_id"()))
$$;
REVOKE ALL ON FUNCTION "guest_room_plan"(TEXT) FROM PUBLIC;

-- The restricted role may call them straight away (src/core/app-role-grants.ts lists them).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cc_app') THEN
    GRANT EXECUTE ON FUNCTION "public_gift_names"(TEXT) TO cc_app;
    GRANT EXECUTE ON FUNCTION "guest_room_plan"(TEXT) TO cc_app;
  END IF;
END $$;
