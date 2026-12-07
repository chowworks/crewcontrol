-- Drop-outs (owner's decision, 2026-12-06): an accepted guest who drops out comes off the trip with the refund the
-- organizer sent them, worked out from what they paid and the refund terms they signed (a deposit kept, or nothing
-- until the spot is filled), and changeable later. Travel HQ records it and moves no money. Their payments stay
-- confirmed; the refund is one amount on the guest. Both columns are cleared when they're put back on the trip.
ALTER TABLE "Guest" ADD COLUMN "droppedOutAt" TIMESTAMP(3);
ALTER TABLE "Guest" ADD COLUMN "dropOutRefundCents" INTEGER;
ALTER TABLE "Guest" ADD CONSTRAINT "Guest_drop_out_check" CHECK (
  ("droppedOutAt" IS NULL AND "dropOutRefundCents" IS NULL)
  OR ("droppedOutAt" IS NOT NULL AND "dropOutRefundCents" >= 0 AND "status" = 'declined')
);

-- The history logs a drop-out as dropped_out with the refund, and a later change to it as drop_out_refund_changed; the
-- rest of guest_logged is as the withdraw_offer migration left it. A guest can't set either column on their own row:
-- guest_self_limits lets them change only their room wish.
CREATE OR REPLACE FUNCTION "guest_logged"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM "guest_event"(NEW, 'joined', NEW."createdAt", NULL, NULL);
    IF NEW."waitlistedAt" IS NOT NULL THEN
      PERFORM "guest_event"(NEW, 'waitlisted', NEW."waitlistedAt", NULL, NULL);
    END IF;
    IF NEW."status" = 'approved' THEN
      PERFORM "guest_event"(NEW, 'accepted', NEW."createdAt", NULL, NULL);
    ELSIF NEW."status" = 'declined' THEN
      PERFORM "guest_event"(NEW, 'turned_down', NEW."createdAt", NULL, NULL);
    END IF;
    IF NEW."refundSentAt" IS NOT NULL THEN
      PERFORM "guest_event"(NEW, 'refund_sent', NEW."refundSentAt", NULL, NULL);
    END IF;
    RETURN NULL;
  END IF;
  -- Putting a turned-down guest back clears their refund so they pay again: that is one step, not an undone refund
  -- (the refund was sent).
  IF OLD."status" = 'declined' AND NEW."status" = 'interested' THEN
    PERFORM "guest_event"(NEW, 'put_back', NULL, NULL, NULL);
    IF NEW."roomId" IS DISTINCT FROM OLD."roomId" THEN
      PERFORM "guest_event"(NEW, 'room_changed', NULL, OLD."roomId", NEW."roomId");
    END IF;
    RETURN NULL;
  END IF;
  IF NEW."offeredAt" IS NOT NULL AND OLD."offeredAt" IS NULL THEN
    PERFORM "guest_event"(NEW, 'offered', NEW."offeredAt", NULL, NULL);
  ELSIF NEW."offeredAt" IS NULL AND OLD."offeredAt" IS NOT NULL THEN
    PERFORM "guest_event"(NEW, 'offer_withdrawn', NULL, NULL, NULL);
  END IF;
  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    IF NEW."status" = 'declined' AND NEW."droppedOutAt" IS NOT NULL THEN
      PERFORM "guest_event"(NEW, 'dropped_out', NULL, NULL, NULL, NULL, NULL, NEW."dropOutRefundCents");
    ELSE
      PERFORM "guest_event"(NEW, CASE NEW."status" WHEN 'approved' THEN 'accepted'
                                                   WHEN 'declined' THEN 'turned_down'
                                                   ELSE 'put_back' END, NULL, NULL, NULL);
    END IF;
  ELSIF NEW."droppedOutAt" IS NOT NULL AND NEW."dropOutRefundCents" IS DISTINCT FROM OLD."dropOutRefundCents" THEN
    PERFORM "guest_event"(NEW, 'drop_out_refund_changed', NULL, NULL, NULL, NULL, NULL, NEW."dropOutRefundCents");
  END IF;
  IF NEW."refundSentAt" IS DISTINCT FROM OLD."refundSentAt" THEN
    PERFORM "guest_event"(NEW, CASE WHEN NEW."refundSentAt" IS NULL THEN 'refund_undone'
                                    ELSE 'refund_sent' END, NULL, NULL, NULL);
  END IF;
  IF NEW."roomId" IS DISTINCT FROM OLD."roomId" THEN
    PERFORM "guest_event"(NEW, 'room_changed', NULL, OLD."roomId", NEW."roomId");
  END IF;
  IF ROW(NEW."firstName", NEW."lastName", NEW."email", NEW."phone")
     IS DISTINCT FROM ROW(OLD."firstName", OLD."lastName", OLD."email", OLD."phone") THEN
    PERFORM "guest_event"(NEW, 'contact_changed', NULL, NULL, NULL, array_to_string(ARRAY[
      CASE WHEN ROW(NEW."firstName", NEW."lastName") IS DISTINCT FROM ROW(OLD."firstName", OLD."lastName")
           THEN 'name' END,
      CASE WHEN NEW."email" IS DISTINCT FROM OLD."email" THEN 'email' END,
      CASE WHEN NEW."phone" IS DISTINCT FROM OLD."phone" THEN 'phone' END], ','));
  END IF;
  RETURN NULL;
END $$;
