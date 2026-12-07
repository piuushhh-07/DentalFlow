BEGIN;

CREATE TABLE public.billing_notification_scan_checkpoint (
  "id" INTEGER NOT NULL DEFAULT 1,
  "clinicId" UUID,
  "membershipId" UUID,
  "lastCompletedAt" TIMESTAMPTZ(6),
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "billing_notification_scan_checkpoint_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bnsc_singleton" CHECK ("id" = 1),
  CONSTRAINT "bnsc_cursor" CHECK ("clinicId" IS NOT NULL OR "membershipId" IS NULL)
);

ALTER TABLE public.billing_notification_scan_checkpoint ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.billing_notification_scan_checkpoint FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
