-- A trip's own waitlist buffer (issue #141): Trip.options.waitlistBufferPercent, set by its owners in the Danger zone,
-- replaces System Settings' for that trip. As before (20261128020000_gifts) otherwise. No data changes.
CREATE OR REPLACE FUNCTION "trip_waitlisting"(trip_id TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  t "Trip";
  spots_left INTEGER;
  in_line INTEGER;
  buffer INTEGER;
BEGIN
  SELECT * INTO t FROM "Trip" WHERE "id" = trip_id;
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
