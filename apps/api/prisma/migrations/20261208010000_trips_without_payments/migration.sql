-- Trips that don't collect payments (issue #153; owner's decisions, 2026-12-07): the organizer runs the crew in Travel
-- HQ (who's in, key dates, reminders, announcements) and no money is tracked. Guests join without a trip agreement,
-- and only two ways in make sense: the organizer accepts each one, or the first to join get in while spots are left.
-- Paying first needs a payment, so a trip that doesn't collect them can't use it.
ALTER TABLE "Trip" ADD COLUMN "collectsPayments" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Trip" ADD CONSTRAINT "Trip_collects_payments_join_mode_check"
  CHECK ("collectsPayments" OR "joinMode" <> 'pay_first');

-- First to join gets in: on a trip that doesn't collect payments and lets the first to join in, a guest the caller just
-- joined (themselves, or a traveler they signed up) is accepted at once, unless the trip put them on the waitlist. Two
-- joining for the last spot at once: guest_spot_fits refuses the second, who goes on the waitlist instead. Returns
-- whether they were accepted. Accepting is the trip's rule, not the guest's doing, so it runs with no person (the
-- guest's own limits don't apply to it) and puts the caller back after, as claim_gift does.
CREATE FUNCTION "accept_on_join"(guest_id TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  caller TEXT := "app_user_id"();
  g "Guest";
  t "Trip";
BEGIN
  SELECT * INTO g FROM "Guest" WHERE "id" = guest_id FOR UPDATE;
  IF NOT FOUND OR caller IS NULL
     OR NOT (g."userId" IS NOT DISTINCT FROM caller
             OR (g."userId" IS NULL AND g."managedByUserId" IS NOT DISTINCT FROM caller)) THEN
    RAISE EXCEPTION 'not_your_guest' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO t FROM "Trip" WHERE "id" = g."tripId";
  IF t."collectsPayments" OR t."joinMode" <> 'first_come'
     OR g."status" <> 'interested' OR g."waitlistedAt" IS NOT NULL THEN
    RETURN false;
  END IF;
  PERFORM set_config('app.user_id', '', true);
  BEGIN
    UPDATE "Guest" SET "status" = 'approved' WHERE "id" = g."id";
  EXCEPTION WHEN check_violation THEN
    UPDATE "Guest" SET "waitlistedAt" = CURRENT_TIMESTAMP WHERE "id" = g."id";
    PERFORM set_config('app.user_id', caller, true);
    RETURN false;
  END;
  PERFORM set_config('app.user_id', caller, true);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION "accept_on_join"(TEXT) FROM PUBLIC;

-- Who may look after a guest, as 20261028050000_responsible_party, except that on a trip that doesn't collect payments
-- nobody signs an agreement, so joining the trip stands in for having signed it.
CREATE OR REPLACE FUNCTION "guest_manager_fits"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF "app_user_id"() IS NULL OR NEW."managedByUserId" IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."managedByUserId" IS DISTINCT FROM "app_user_id"() THEN
      RAISE EXCEPTION 'Only the person signing a traveler up looks after them' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW."managedByUserId" IS NOT DISTINCT FROM OLD."managedByUserId" THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "Guest" WHERE "tripId" = NEW."tripId" AND "userId" = NEW."managedByUserId"
                                         AND "id" <> NEW."id")
     OR (NOT EXISTS (SELECT 1 FROM "AgreementSignature" WHERE "guestId" = NEW."id")
         AND (SELECT "collectsPayments" FROM "Trip" WHERE "id" = NEW."tripId")) THEN
    RAISE EXCEPTION 'manager_not_on_trip' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cc_app') THEN
    GRANT EXECUTE ON FUNCTION "accept_on_join"(TEXT) TO cc_app;
  END IF;
END $$;
