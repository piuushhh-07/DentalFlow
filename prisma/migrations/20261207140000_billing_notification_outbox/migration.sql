BEGIN;

CREATE TYPE public."BillingNotificationStatus" AS ENUM (
  'PENDING', 'PROCESSING', 'SENT', 'RETRY', 'UNCERTAIN', 'DEAD', 'SKIPPED'
);

CREATE TABLE public.billing_notification_deliveries (
  "id" UUID NOT NULL,
  "clinicId" UUID NOT NULL,
  "subscriptionId" UUID NOT NULL,
  "recipientUserId" UUID NOT NULL,
  "intentKey" VARCHAR(200) NOT NULL,
  "status" public."BillingNotificationStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processingToken" UUID,
  "processingUntil" TIMESTAMPTZ(6),
  "providerMessageId" VARCHAR(128),
  "sentAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "billing_notification_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bnd_subscription_fk" FOREIGN KEY ("subscriptionId", "clinicId")
    REFERENCES public.clinic_subscriptions ("id", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "bnd_recipient_fk" FOREIGN KEY ("recipientUserId", "clinicId")
    REFERENCES public.clinic_memberships ("userId", "clinicId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "bnd_attempt_count" CHECK ("attemptCount" BETWEEN 0 AND 5),
  CONSTRAINT "bnd_processing_lease" CHECK (
    ("status" = 'PROCESSING' AND "processingToken" IS NOT NULL AND "processingUntil" IS NOT NULL)
    OR ("status" <> 'PROCESSING' AND "processingToken" IS NULL AND "processingUntil" IS NULL)
  ),
  CONSTRAINT "bnd_sent_evidence" CHECK (
    ("status" = 'SENT' AND "sentAt" IS NOT NULL AND "providerMessageId" IS NOT NULL)
    OR ("status" <> 'SENT' AND "sentAt" IS NULL AND "providerMessageId" IS NULL)
  )
);

CREATE UNIQUE INDEX "bnd_recipient_intent_key"
  ON public.billing_notification_deliveries ("clinicId", "recipientUserId", "intentKey");
CREATE INDEX "bnd_due_idx" ON public.billing_notification_deliveries ("status", "nextAttemptAt");
CREATE INDEX "bnd_lease_idx" ON public.billing_notification_deliveries ("status", "processingUntil");
CREATE INDEX "bnd_subscription_idx" ON public.billing_notification_deliveries ("subscriptionId", "clinicId");
CREATE INDEX "bnd_recipient_idx" ON public.billing_notification_deliveries ("recipientUserId", "clinicId");

ALTER TABLE public.billing_notification_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.billing_notification_deliveries FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
