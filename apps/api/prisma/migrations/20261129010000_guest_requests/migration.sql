-- Requests to guests (issue #18; owner's decisions, 2026-10-29 and 2026-11-28): an organizer asks every guest on the
-- trip the same questions (pickup times, what they eat) and sees who hasn't answered. Answers are treated as if they
-- might hold sensitive details: the API encrypts them with a key kept apart from the database, the hourly run deletes
-- them 30 days after the trip ends, and they are never on the trip page or in the admin's read-only view (no admin
-- policy here). New tables only; no data is changed.
SET lock_timeout = '10s';

-- Who answers is worked out when read: 'accepted' (the default) or 'joined' (everyone who signed and wasn't turned down).
CREATE TABLE "GuestRequest" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "tripId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "audience" TEXT NOT NULL DEFAULT 'accepted',
    "dueDate" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "sendOn" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "answersDeletedAt" TIMESTAMP(3),

    CONSTRAINT "GuestRequest_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "GuestRequest_audience_check" CHECK ("audience" IN ('accepted', 'joined')),
    -- 'scheduled' waits for its sendOn day (the hourly run sends it); guests don't see it until then.
    CONSTRAINT "GuestRequest_status_check" CHECK ("status" IN ('scheduled', 'open', 'closed')),
    CONSTRAINT "GuestRequest_closed_check" CHECK (("status" = 'closed') = ("closedAt" IS NOT NULL)),
    CONSTRAINT "GuestRequest_sendOn_check" CHECK (("status" = 'scheduled') = ("sendOn" IS NOT NULL)
                                                  AND ("sendOn" IS NULL OR "sendOn" ~ '^\d{4}-\d{2}-\d{2}$')),
    CONSTRAINT "GuestRequest_title_check" CHECK (length("title") BETWEEN 1 AND 100),
    CONSTRAINT "GuestRequest_note_check" CHECK (length("note") <= 1000),
    CONSTRAINT "GuestRequest_dueDate_check" CHECK ("dueDate" ~ '^\d{4}-\d{2}-\d{2}$'),
    CONSTRAINT "GuestRequest_questions_check" CHECK (jsonb_typeof("questions") = 'array')
);
CREATE UNIQUE INDEX "GuestRequest_id_tripId_key" ON "GuestRequest"("id", "tripId");
CREATE INDEX "GuestRequest_tripId_idx" ON "GuestRequest"("tripId");
ALTER TABLE "GuestRequest" ADD CONSTRAINT "GuestRequest_tripId_fkey"
  FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One guest's answers to one request, sealed by the API (never readable in the database). Who answered: the guest,
-- who looks after them, or an organizer who heard it from them.
CREATE TABLE "GuestRequestAnswer" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid()::TEXT,
    "tripId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "answers" TEXT NOT NULL,
    "answeredByUserId" TEXT NOT NULL,
    "answeredByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestRequestAnswer_pkey" PRIMARY KEY ("id"),
    -- Sealed text only: "v1." and the parts the API wrote, never plain answers.
    CONSTRAINT "GuestRequestAnswer_sealed_check" CHECK ("answers" LIKE 'v1.%' AND length("answers") <= 60000)
);
CREATE UNIQUE INDEX "GuestRequestAnswer_requestId_guestId_key" ON "GuestRequestAnswer"("requestId", "guestId");
CREATE INDEX "GuestRequestAnswer_tripId_idx" ON "GuestRequestAnswer"("tripId");
CREATE INDEX "GuestRequestAnswer_guestId_idx" ON "GuestRequestAnswer"("guestId");
ALTER TABLE "GuestRequestAnswer" ADD CONSTRAINT "GuestRequestAnswer_requestId_tripId_fkey"
  FOREIGN KEY ("requestId", "tripId") REFERENCES "GuestRequest"("id", "tripId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuestRequestAnswer" ADD CONSTRAINT "GuestRequestAnswer_guestId_tripId_fkey"
  FOREIGN KEY ("guestId", "tripId") REFERENCES "Guest"("id", "tripId") ON DELETE CASCADE ON UPDATE CASCADE;

-- The trip's members write and read its requests; a guest reads those sent to them (or a traveler they look after):
-- not one still scheduled, and an accepted-only one only once accepted, as announcements (app_on_trip). The API
-- also leaves out the waitlist. No admin policy: not in the read-only view.
ALTER TABLE "GuestRequest" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "GuestRequest" FOR SELECT
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[])
         OR ("status" <> 'scheduled' AND "app_on_trip"("tripId", "audience" = 'accepted')));
CREATE POLICY "tenant_insert" ON "GuestRequest" FOR INSERT
  WITH CHECK ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]) AND "createdByUserId" = (SELECT "app_user_id"()));
CREATE POLICY "tenant_update" ON "GuestRequest" FOR UPDATE
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]))
  WITH CHECK ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]));
CREATE POLICY "tenant_delete" ON "GuestRequest" FOR DELETE
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]));

-- Answers: the trip's members, and the guest (or who looks after them) for their own row, as themselves, while the
-- request is open and asks them (not turned down; accepted, when it asks only accepted guests). Only the trip's members (and the hourly run, as trusted work) delete them.
ALTER TABLE "GuestRequestAnswer" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant_read" ON "GuestRequestAnswer" FOR SELECT
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[])
         OR "guestId" = ANY ((SELECT "app_guest_ids"())::TEXT[]));
CREATE POLICY "tenant_insert" ON "GuestRequestAnswer" FOR INSERT
  WITH CHECK ("answeredByUserId" = (SELECT "app_user_id"())
              AND ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[])
                   OR ("guestId" = ANY ((SELECT "app_guest_ids"())::TEXT[])
                       AND EXISTS (SELECT 1 FROM "GuestRequest" r JOIN "Guest" g ON g."id" = "GuestRequestAnswer"."guestId"
                                    WHERE r."id" = "GuestRequestAnswer"."requestId" AND r."status" = 'open'
                                      AND g."status" <> 'declined'
                                      AND (r."audience" = 'joined' OR g."status" = 'approved')))));
CREATE POLICY "tenant_update" ON "GuestRequestAnswer" FOR UPDATE
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[])
         OR "guestId" = ANY ((SELECT "app_guest_ids"())::TEXT[]))
  WITH CHECK ("answeredByUserId" = (SELECT "app_user_id"())
              AND ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[])
                   OR ("guestId" = ANY ((SELECT "app_guest_ids"())::TEXT[])
                       AND EXISTS (SELECT 1 FROM "GuestRequest" r JOIN "Guest" g ON g."id" = "GuestRequestAnswer"."guestId"
                                    WHERE r."id" = "GuestRequestAnswer"."requestId" AND r."status" = 'open'
                                      AND g."status" <> 'declined'
                                      AND (r."audience" = 'joined' OR g."status" = 'approved')))));
CREATE POLICY "tenant_delete" ON "GuestRequestAnswer" FOR DELETE
  USING ("tripId" = ANY ((SELECT "app_trip_ids"())::TEXT[]));

-- The trip log's line for what the hourly run does to a request: 'sent_on_schedule' (a scheduled one went out) or
-- 'answers_deleted' (only that they were removed, never the answers). Trusted work has no person, so it can't use
-- log_trip_change.
CREATE FUNCTION "log_request_run"(request_id TEXT, action TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT "app_is_system"() THEN RAISE EXCEPTION 'Trusted work only' USING ERRCODE = '42501'; END IF;
  IF action NOT IN ('sent_on_schedule', 'answers_deleted') THEN RAISE EXCEPTION 'Unknown action' USING ERRCODE = '22023'; END IF;
  INSERT INTO "TripLog" ("tripId", "kind", "details")
  SELECT r."tripId", 'change',
         jsonb_build_object('what', 'request', 'action', action, 'title', r."title")
    FROM "GuestRequest" r WHERE r."id" = request_id;
END $$;
REVOKE ALL ON FUNCTION "log_request_run"(TEXT, TEXT) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cc_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "GuestRequest", "GuestRequestAnswer" TO cc_app;
    GRANT EXECUTE ON FUNCTION "log_request_run"(TEXT, TEXT) TO cc_app;
  END IF;
END $$;
