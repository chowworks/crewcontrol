-- The organizer picks the time zone joining closes on (issue #182; owner's decision, 2026-12-18), since the crew may live
-- somewhere other than where the trip goes. "joinClosesZone" is an IANA zone, or null for the trip's own "timeZone".
-- trip_join_closed reads it; an unknown zone reads as New York, as before. No data changes.
SET lock_timeout = '10s';

ALTER TABLE "Trip" ADD COLUMN "joinClosesZone" TEXT;

CREATE OR REPLACE FUNCTION "trip_join_closed"(trip_id TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  closes TEXT;
  zone TEXT;
BEGIN
  SELECT "joinClosesAt", COALESCE(NULLIF("joinClosesZone", ''), "timeZone") INTO closes, zone
    FROM "Trip" WHERE "id" = trip_id;
  IF closes IS NULL THEN RETURN false; END IF;
  BEGIN
    RETURN (closes::TIMESTAMP AT TIME ZONE zone) <= CURRENT_TIMESTAMP;
  EXCEPTION WHEN invalid_parameter_value THEN
    RETURN (closes::TIMESTAMP AT TIME ZONE 'America/New_York') <= CURRENT_TIMESTAMP;
  END;
END $$;
