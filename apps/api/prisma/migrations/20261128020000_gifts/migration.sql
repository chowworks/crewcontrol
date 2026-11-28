-- Gift a trip spot (issue #124). An organizer gives someone a spot as a gift: a private link, used once, that holds a
-- spot from the moment it's made. Whoever signs in through it and signs the agreement is accepted, and the spot's price
-- is covered by a 'gift' on their balance, counted as money the giver put in. A gift can also go to someone already on
-- the trip: an organizer adds the 'gift' to their balance. Recorded only: no money moves.

-- ── A gift on a balance ──────────────────────────────────────────────────────
-- Like a credit, it lowers what the guest has left to pay (adjustment_fits, spot_due and payment_self_limits already
-- count every kind but 'charge' that way); Trip Financials counts it apart, as the giver's money.
ALTER TABLE "BalanceAdjustment" DROP CONSTRAINT "BalanceAdjustment_kind_check";
ALTER TABLE "BalanceAdjustment" ADD CONSTRAINT "BalanceAdjustment_kind_check"
  CHECK ("kind" IN ('credit', 'charge', 'gift'));

-- ── Gift links ───────────────────────────────────────────────────────────────
CREATE TABLE "GuestInvite" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "tripId" TEXT NOT NULL,
    -- The secret in the link: whoever holds it can open the gift.
    "token" TEXT NOT NULL,
    -- Who it's for, by first name, and the giver's note.
    "name" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "occasion" TEXT NOT NULL DEFAULT 'just_because',
    -- The preview and first screen show a wrapped gift, never the trip.
    "surprise" BOOLEAN NOT NULL DEFAULT true,
    -- The spot is a gift (its price covered). Always true for now; an invite to pay as usual can come later.
    "gift" BOOLEAN NOT NULL DEFAULT true,
    -- Only someone signed in with this email may claim it (lowercased); null for anyone with the link.
    "email" TEXT,
    "giverName" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- Claimed: when, and by which guest (null again if that guest row is later removed).
    "guestId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "cancelledByUserId" TEXT,

    CONSTRAINT "GuestInvite_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GuestInvite_token_check" CHECK (length("token") >= 16),
    CONSTRAINT "GuestInvite_name_check" CHECK (length(trim("name")) BETWEEN 1 AND 60),
    CONSTRAINT "GuestInvite_note_check" CHECK (length("note") <= 500),
    CONSTRAINT "GuestInvite_occasion_check" CHECK ("occasion" IN ('birthday', 'celebration', 'just_because')),
    CONSTRAINT "GuestInvite_email_check" CHECK ("email" IS NULL OR ("email" = lower("email") AND "email" LIKE '%@%')),
    CONSTRAINT "GuestInvite_used_check" CHECK ("claimedAt" IS NULL OR "cancelledAt" IS NULL)
);
CREATE UNIQUE INDEX "GuestInvite_token_key" ON "GuestInvite"("token");
CREATE INDEX "GuestInvite_tripId_idx" ON "GuestInvite"("tripId");
ALTER TABLE "GuestInvite" ADD CONSTRAINT "GuestInvite_tripId_fkey"
  FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuestInvite" ADD CONSTRAINT "GuestInvite_guestId_fkey"
  FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TRIGGER "GuestInvite_3_keep" BEFORE UPDATE ON "GuestInvite"
  FOR EACH ROW EXECUTE FUNCTION "forbid_reparent"('tripId', 'token', 'createdByUserId');

-- An organizer's only change is cancelling a gift nobody claimed yet, once, as themselves. Claiming is trusted work
-- (claim_gift), which runs with no person.
CREATE FUNCTION "gift_only_cancelled"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF "app_user_id"() IS NULL THEN
    RETURN NEW;
  END IF;
  IF OLD."cancelledAt" IS NOT NULL OR OLD."claimedAt" IS NOT NULL OR NEW."cancelledAt" IS NULL
     OR NEW."cancelledByUserId" IS DISTINCT FROM "app_user_id"()
     OR (to_jsonb(NEW) - 'cancelledAt' - 'cancelledByUserId')
        IS DISTINCT FROM (to_jsonb(OLD) - 'cancelledAt' - 'cancelledByUserId') THEN
    RAISE EXCEPTION 'A gift can only be cancelled before it is claimed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "GuestInvite_4_only_cancelled" BEFORE UPDATE ON "GuestInvite"
  FOR EACH ROW EXECUTE FUNCTION "gift_only_cancelled"();
REVOKE ALL ON FUNCTION "gift_only_cancelled"() FROM PUBLIC;

-- The trip's members read its gifts, give them (as themselves) and cancel them; the admin and trusted work read them.
-- Nobody deletes one: they go with their trip.
ALTER TABLE "GuestInvite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "GuestInvite" FOR SELECT
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]) OR (SELECT "app_is_system"()) OR (SELECT "app_is_admin"()));
CREATE POLICY "tenant_insert" ON "GuestInvite" FOR INSERT
  WITH CHECK ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]) AND "createdByUserId" = (SELECT "app_user_id"())
              AND "guestId" IS NULL AND "claimedAt" IS NULL AND "cancelledAt" IS NULL);
CREATE POLICY "tenant_update" ON "GuestInvite" FOR UPDATE
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]))
  WITH CHECK ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]));

-- ── Spots held by gifts ──────────────────────────────────────────────────────
-- A gift link holds a spot until it's claimed or cancelled.
CREATE FUNCTION "open_gift_spots"(trip_id TEXT) RETURNS INTEGER
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT COUNT(*)::INTEGER FROM "GuestInvite"
   WHERE "tripId" = trip_id AND "claimedAt" IS NULL AND "cancelledAt" IS NULL
$$;
REVOKE ALL ON FUNCTION "open_gift_spots"(TEXT) FROM PUBLIC;

-- As before (20261023020000_join_and_agreements), with the spots gifts hold.
CREATE OR REPLACE FUNCTION "public_spots_taken"(trip_id TEXT) RETURNS INTEGER
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN t."published"
              THEN (SELECT COUNT(*)::INTEGER FROM "Guest" g WHERE g."tripId" = trip_id AND g."status" = 'approved')
                   + "open_gift_spots"(trip_id)
              ELSE 0 END
    FROM "Trip" t WHERE t."id" = trip_id
$$;

-- As before (20261026030000_system_settings), with the spots gifts hold.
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
  SELECT COALESCE((SELECT "waitlistBufferPercent" FROM "SystemSettings" WHERE "id" = 1), 10) INTO buffer;
  SELECT COUNT(*) INTO in_line FROM "Guest"
   WHERE "tripId" = trip_id AND "status" = 'interested' AND "refundSentAt" IS NULL
     AND ("waitlistedAt" IS NULL OR "offeredAt" IS NOT NULL);
  RETURN in_line >= spots_left + CEIL(spots_left * buffer / 100.0)::INTEGER;
END $$;

-- As before (20261028050000_responsible_party), with the spots gifts hold.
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

-- ── Opening and claiming a gift ──────────────────────────────────────────────
-- A gift link as the person who opens it needs it, found by its secret: never by id, and only one at a time. The
-- email stays on the server: the API only says whether there is one.
CREATE FUNCTION "gift_by_token"(gift_token TEXT)
RETURNS TABLE ("id" TEXT, "tripId" TEXT, "name" TEXT, "note" TEXT, "occasion" TEXT, "surprise" BOOLEAN,
               "email" TEXT, "giverName" TEXT, "claimedAt" TIMESTAMP(3), "cancelledAt" TIMESTAMP(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT i."id", i."tripId", i."name", i."note", i."occasion", i."surprise", i."email", i."giverName",
         i."claimedAt", i."cancelledAt"
    FROM "GuestInvite" i WHERE i."token" = gift_token
$$;
REVOKE ALL ON FUNCTION "gift_by_token"(TEXT) FROM PUBLIC;

-- The signed-in guest who just signed the agreement claims the gift they came from: it's marked used, the spot's price
-- is covered by a 'gift' on their balance in the giver's name, and they're accepted (off the waitlist: the gift held
-- their spot). Only their own guest row, on the gift's trip, with a signature. Returns false when the gift was already
-- claimed or cancelled. What follows the checks is the giver's doing, not the guest's, so it runs with no person (the
-- guest's own limits don't apply to it) and puts the caller back after.
CREATE FUNCTION "claim_gift"(gift_token TEXT, guest_id TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  caller TEXT := "app_user_id"();
  inv "GuestInvite";
  g "Guest";
  price INTEGER;
BEGIN
  SELECT * INTO inv FROM "GuestInvite" WHERE "token" = gift_token FOR UPDATE;
  IF NOT FOUND OR inv."claimedAt" IS NOT NULL OR inv."cancelledAt" IS NOT NULL THEN
    RETURN false;
  END IF;
  SELECT * INTO g FROM "Guest" WHERE "id" = guest_id AND "tripId" = inv."tripId" FOR UPDATE;
  IF NOT FOUND OR caller IS NULL OR g."userId" IS DISTINCT FROM caller OR g."status" = 'declined' THEN
    RAISE EXCEPTION 'not_your_gift' USING ERRCODE = '42501';
  END IF;
  SELECT "priceCents" INTO price FROM "AgreementSignature" WHERE "guestId" = g."id";
  IF price IS NULL THEN
    RAISE EXCEPTION 'not_signed' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.user_id', '', true);
  UPDATE "GuestInvite" SET "guestId" = g."id", "claimedAt" = CURRENT_TIMESTAMP WHERE "id" = inv."id";
  IF inv."gift" AND price > 0 THEN
    INSERT INTO "BalanceAdjustment" ("tripId", "guestId", "kind", "amountCents", "reason", "createdByUserId")
    VALUES (g."tripId", g."id", 'gift', price, 'Gift from ' || inv."giverName", inv."createdByUserId");
  END IF;
  UPDATE "Guest" SET "status" = 'approved', "waitlistedAt" = NULL, "offeredAt" = NULL WHERE "id" = g."id";
  PERFORM set_config('app.user_id', caller, true);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION "claim_gift"(TEXT, TEXT) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cc_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "GuestInvite" TO cc_app;
    GRANT EXECUTE ON FUNCTION "gift_by_token"(TEXT), "claim_gift"(TEXT, TEXT) TO cc_app;
  END IF;
END $$;
