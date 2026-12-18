BEGIN;

-- Expand the fixed event-key vocabulary without modifying existing receipts.
ALTER TABLE public.notification_read_receipts
  DROP CONSTRAINT notification_receipt_event_key_check,
  ADD CONSTRAINT notification_receipt_event_key_check CHECK (
    "eventKey" ~ '^(payment|support|support-reply):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  );

COMMIT;
