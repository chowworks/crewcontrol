-- Add-ons (issue #14, a paid feature; owner's decisions, 2026-12-18): extras a guest picks for a price, like a boat day
-- ($85) or an airport transfer ($45). The organizer lists them on the trip (Trip.addOns, JSON: id, name, price, an
-- optional limit and last day). Each one a guest picks is a charge on their balance, a BalanceAdjustment naming the
-- add-on, so balances, plans, reminders and history count it as they count any charge. Picked after signing, it needs
-- no new signature; picked while signing, the signature keeps it too (AgreementSignature.addOns). Travel HQ moves no
-- money: it records what the guest owes the organizer.
SET lock_timeout = '10s';

ALTER TABLE "Trip" ADD COLUMN "addOns" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "AgreementSignature" ADD COLUMN "addOns" JSONB NOT NULL DEFAULT '[]';

-- The add-on a charge is for; null for every other credit, charge and gift.
ALTER TABLE "BalanceAdjustment" ADD COLUMN "addOnId" TEXT;
ALTER TABLE "BalanceAdjustment" ADD CONSTRAINT "BalanceAdjustment_add_on_check"
  CHECK ("addOnId" IS NULL OR "kind" = 'charge');
-- One of each add-on per guest while it counts (the organizer can take it off and add it again).
CREATE UNIQUE INDEX "BalanceAdjustment_add_on_once" ON "BalanceAdjustment"("guestId", "addOnId")
  WHERE "addOnId" IS NOT NULL AND "removedAt" IS NULL;

-- A charge for an add-on is at its price and in its name, taken from the trip, never from whoever adds it, and only
-- while places are left under its limit (guests turned down, or waiting on the waitlist without an offer, don't hold
-- one). The guest's row and then the trip's are locked first, in the order accepting a guest takes them, so two guests
-- taking the last place at the same moment can't both have it. A guest adds one only for themselves or a traveler they
-- look after, once they've signed, off the waitlist, while the trip collects payments, before its last day (or the trip's
-- last day), and never on a spot given as a gift (gifted guests see no prices). The trip's organizers may add one for
-- any of its guests, also after its last day.
CREATE FUNCTION "add_on_fits"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  t "Trip";
  a JSONB;
  g "Guest";
  taken INTEGER;
  member BOOLEAN;
BEGIN
  IF NEW."addOnId" IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO g FROM "Guest" WHERE "id" = NEW."guestId" FOR UPDATE;
  SELECT * INTO t FROM "Trip" WHERE "id" = NEW."tripId" FOR UPDATE;
  SELECT x INTO a FROM jsonb_array_elements(t."addOns") x WHERE x->>'id' = NEW."addOnId";
  IF a IS NULL THEN
    RAISE EXCEPTION 'add_on_gone' USING ERRCODE = '23514';
  END IF;
  NEW."kind" := 'charge';
  NEW."amountCents" := (a->>'priceCents')::INTEGER;
  NEW."reason" := a->>'name';
  member := "app_user_id"() IS NULL OR NEW."tripId" = ANY ("app_trip_ids"());
  IF NOT member THEN
    IF g."id" IS NULL OR NOT (g."id" = ANY ("app_guest_ids"())) OR g."status" = 'declined'
       OR (g."status" <> 'approved' AND g."waitlistedAt" IS NOT NULL AND g."offeredAt" IS NULL)
       OR NOT t."collectsPayments"
       OR NOT EXISTS (SELECT 1 FROM "AgreementSignature" s WHERE s."guestId" = g."id")
       OR EXISTS (SELECT 1 FROM "BalanceAdjustment" b
                   WHERE b."guestId" = g."id" AND b."kind" = 'gift' AND b."removedAt" IS NULL) THEN
      RAISE EXCEPTION 'add_on_not_yours' USING ERRCODE = '42501';
    END IF;
    IF (now() AT TIME ZONE t."timeZone")::DATE > COALESCE(a->>'lastDay', t."endDate")::DATE THEN
      RAISE EXCEPTION 'add_on_closed' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF a->>'limit' IS NOT NULL THEN
    SELECT COUNT(*) INTO taken
      FROM "BalanceAdjustment" b JOIN "Guest" x ON x."id" = b."guestId"
     WHERE b."tripId" = NEW."tripId" AND b."addOnId" = NEW."addOnId" AND b."removedAt" IS NULL
       AND x."status" <> 'declined'
       AND NOT (x."status" <> 'approved' AND x."waitlistedAt" IS NOT NULL AND x."offeredAt" IS NULL);
    IF taken >= (a->>'limit')::INTEGER THEN
      RAISE EXCEPTION 'add_on_full' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "BalanceAdjustment_2_add_on" BEFORE INSERT ON "BalanceAdjustment"
  FOR EACH ROW EXECUTE FUNCTION "add_on_fits"();
REVOKE ALL ON FUNCTION "add_on_fits"() FROM PUBLIC;

-- A guest (or whoever looks after them) adds an add-on charge to their own row; add_on_fits checks the rest.
CREATE POLICY "guest_add_on" ON "BalanceAdjustment" FOR INSERT
  WITH CHECK ("addOnId" IS NOT NULL AND "kind" = 'charge' AND "removedAt" IS NULL
              AND "guestId" = ANY ((SELECT "app_guest_ids"())::TEXT[])
              AND "createdByUserId" = (SELECT "app_user_id"()));

-- How many guests picked each add-on of a published trip, for "places left": never who.
CREATE FUNCTION "public_add_ons_taken"(trip_id TEXT)
RETURNS TABLE ("addOnId" TEXT, "taken" INTEGER)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT b."addOnId", COUNT(*)::INTEGER
    FROM "BalanceAdjustment" b JOIN "Guest" g ON g."id" = b."guestId" JOIN "Trip" t ON t."id" = b."tripId"
   WHERE b."tripId" = trip_id AND t."published" AND b."addOnId" IS NOT NULL AND b."removedAt" IS NULL
     AND g."status" <> 'declined'
     AND NOT (g."status" <> 'approved' AND g."waitlistedAt" IS NOT NULL AND g."offeredAt" IS NULL)
   GROUP BY b."addOnId"
$$;
REVOKE ALL ON FUNCTION "public_add_ons_taken"(TEXT) FROM PUBLIC;

-- Add-ons are a paid feature: the admin can give it in Manage Memberships and organizers can ask for it.
ALTER TABLE "Membership" DROP CONSTRAINT "Membership_features_check";
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_features_check"
  CHECK ("features" <@ ARRAY['organizer_link', 'custom_domain', 'room_planner', 'guest_requests', 'gifts',
    'home_screen_badge', 'organizer_dates', 'split_payments', 'add_ons']::TEXT[]);

ALTER TABLE "OrganizerRequest" DROP CONSTRAINT "OrganizerRequest_feature_check";
ALTER TABLE "OrganizerRequest" ADD CONSTRAINT "OrganizerRequest_feature_check"
  CHECK (("kind" = 'feature_access') = ("feature" IS NOT NULL)
    AND ("feature" IS NULL OR "feature" IN ('organizer_link', 'custom_domain', 'room_planner', 'guest_requests',
      'gifts', 'home_screen_badge', 'organizer_dates', 'split_payments', 'add_ons')));
