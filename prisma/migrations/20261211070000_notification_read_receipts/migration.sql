BEGIN;

CREATE TABLE public.notification_read_receipts (
  "clinicId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "eventKey" VARCHAR(80) NOT NULL,
  "readAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT notification_read_receipts_pkey PRIMARY KEY ("clinicId", "userId", "eventKey"),
  CONSTRAINT notification_receipt_member_fk FOREIGN KEY ("userId", "clinicId")
    REFERENCES public.clinic_memberships ("userId", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT notification_receipt_event_key_check CHECK (
    "eventKey" ~ '^(payment|support):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  )
);
CREATE INDEX notification_receipt_member_idx
  ON public.notification_read_receipts ("userId", "clinicId");
ALTER TABLE public.notification_read_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_read_receipts FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
