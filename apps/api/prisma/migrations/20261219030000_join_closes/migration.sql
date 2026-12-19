-- Joining closes on a time the organizer sets (issue #182; owner's decisions, 2026-12-18). "joinClosesAt" is a wall-clock
-- time on the trip's own clock ("timeZone"), 'YYYY-MM-DDTHH:MM', or null. Once it has passed, someone joining goes on
-- the waitlist, as on a full trip: trip_waitlisting says so, and guest_waitlist puts a traveler someone adds for
-- themselves there too. Guests already on the trip keep their spot; a gift link still works (claim_gift takes them off
-- the waitlist). Moving or clearing the time reopens joining. "closeRemindedAt" marks who on the Interested list was
-- emailed that joining closes soon (once each). No data changes.
SET lock_timeout = '10s';

ALTER TABLE "Trip" ADD COLUMN "joinClosesAt" TEXT;
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_joinClosesAt_check"
  CHECK ("joinClosesAt" IS NULL OR "joinClosesAt" ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$');
ALTER TABLE "TripInterest" ADD COLUMN "closeRemindedAt" TIMESTAMP(3);

-- Whether the trip's closing time has come on its own clock. An unknown time zone reads as New York, as the API does.
CREATE FUNCTION "trip_join_closed"(trip_id TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  closes TEXT;
  zone TEXT;
BEGIN
  SELECT "joinClosesAt", "timeZone" INTO closes, zone FROM "Trip" WHERE "id" = trip_id;
  IF closes IS NULL THEN RETURN false; END IF;
  BEGIN
    RETURN (closes::TIMESTAMP AT TIME ZONE zone) <= CURRENT_TIMESTAMP;
  EXCEPTION WHEN invalid_parameter_value THEN
    RETURN (closes::TIMESTAMP AT TIME ZONE 'America/New_York') <= CURRENT_TIMESTAMP;
  END;
END $$;
REVOKE ALL ON FUNCTION "trip_join_closed"(TEXT) FROM PUBLIC;

-- As before (20261202010000_trip_waitlist_buffer), and the waitlist once joining has closed.
CREATE OR REPLACE FUNCTION "trip_waitlisting"(trip_id TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  t "Trip";
  spots_left INTEGER;
  in_line INTEGER;
  buffer INTEGER;
BEGIN
  SELECT * INTO t FROM "Trip" WHERE "id" = trip_id;
  IF "trip_join_closed"(trip_id) THEN RETURN true; END IF;
  IF t."maxGuests" IS NULL THEN RETURN false; END IF;
  SELECT t."maxGuests" - COUNT(*) - "open_gift_spots"(trip_id) INTO spots_left
    FROM "Guest" WHERE "tripId" = trip_id AND "status" = 'approved';
  IF spots_left <= 0 THEN RETURN true; END IF;
  IF t."joinMode" = 'accept_first' THEN RETURN false; END IF;
  IF jsonb_typeof(t."options" -> 'waitlistBufferPercent') = 'number' THEN
    buffer := LEAST(100, GREATEST(0, (t."options" ->> 'waitlistBufferPercent')::NUMERIC::INTEGER));
  ELSE
    SELECT COALESCE((SELECT "waitlistBufferPercent" FROM "SystemSettings" WHERE "id" = 1), 10) INTO buffer;
  END IF;
  SELECT COUNT(*) INTO in_line FROM "Guest"
   WHERE "tripId" = trip_id AND "status" = 'interested' AND "refundSentAt" IS NULL
     AND ("waitlistedAt" IS NULL OR "offeredAt" IS NOT NULL);
  RETURN in_line >= spots_left + CEIL(spots_left * buffer / 100.0)::INTEGER;
END $$;

-- As before (20261128020000_gifts), and the waitlist once joining has closed, for a traveler someone adds too.
CREATE OR REPLACE FUNCTION "guest_waitlist"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  max_guests INTEGER;
  signer "Guest";
BEGIN
  IF "app_user_id"() IS NULL OR NEW."tripId" = ANY ("app_trip_ids"()) THEN
    RETURN NEW;
  END IF;
  SELECT "maxGuests" INTO max_guests FROM "Trip" WHERE "id" = NEW."tripId" FOR UPDATE;
  IF NEW."userId" IS NULL AND NEW."managedByUserId" IS NOT NULL THEN
    IF (SELECT COUNT(*) FROM "Guest"
         WHERE "tripId" = NEW."tripId" AND "managedByUserId" = NEW."managedByUserId") >= 10 THEN
      RAISE EXCEPTION 'too_many_travelers' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM "Guest"
                WHERE "tripId" = NEW."tripId" AND "managedByUserId" IS NULL AND lower("email") = lower(NEW."email")
                  AND "userId" IS DISTINCT FROM NEW."managedByUserId") THEN
      RAISE EXCEPTION 'email_taken' USING ERRCODE = '23505';
    END IF;
    SELECT * INTO signer FROM "Guest"
     WHERE "tripId" = NEW."tripId" AND "userId" = NEW."managedByUserId" AND "status" <> 'declined';
    NEW."waitlistedAt" := CASE
      WHEN max_guests IS NOT NULL
           AND (SELECT COUNT(*) FROM "Guest" WHERE "tripId" = NEW."tripId" AND "status" = 'approved')
               + "open_gift_spots"(NEW."tripId") >= max_guests
        THEN CURRENT_TIMESTAMP
      WHEN "trip_join_closed"(NEW."tripId") THEN CURRENT_TIMESTAMP
      WHEN signer."id" IS NOT NULL
        THEN CASE WHEN signer."status" = 'interested' AND signer."waitlistedAt" IS NOT NULL
                       AND signer."offeredAt" IS NULL THEN CURRENT_TIMESTAMP END
      WHEN "trip_waitlisting"(NEW."tripId") THEN CURRENT_TIMESTAMP
    END;
  ELSE
    NEW."waitlistedAt" := CASE WHEN "trip_waitlisting"(NEW."tripId") THEN CURRENT_TIMESTAMP END;
  END IF;
  NEW."offeredAt" := NULL;
  RETURN NEW;
END $$;
