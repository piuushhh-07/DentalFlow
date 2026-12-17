BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.platform_coupon_redemptions LIMIT 1) THEN
    RAISE EXCEPTION 'Coupon redemptions need manual snapshot reconciliation before this migration';
  END IF;
  IF EXISTS (SELECT 1 FROM public.support_ticket_replies LIMIT 1) THEN
    RAISE EXCEPTION 'Support replies need sender/idempotency reconciliation before this migration';
  END IF;
END
$$;

ALTER TABLE public.platform_coupons
  ADD COLUMN "discountDurationCycles" INTEGER NOT NULL DEFAULT 1,
  ADD CONSTRAINT platform_coupon_duration CHECK ("discountDurationCycles" = 1);

ALTER TABLE public.platform_coupon_redemptions
  ADD COLUMN "couponVersion" INTEGER NOT NULL,
  ADD COLUMN "percent" INTEGER NOT NULL,
  ADD COLUMN "discountDurationCycles" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "startsAt" TIMESTAMPTZ(6) NOT NULL,
  ADD COLUMN "endsAt" TIMESTAMPTZ(6) NOT NULL,
  ADD COLUMN "expectedMinor" INTEGER NOT NULL,
  ADD COLUMN "termHash" VARCHAR(64) NOT NULL,
  ADD CONSTRAINT platform_coupon_redemption_coupon_fk
    FOREIGN KEY ("couponCode", "couponVersion")
    REFERENCES public.platform_coupons ("code", "version")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT platform_coupon_redemption_expected_amount
    CHECK ("expectedMinor" BETWEEN 1 AND "originalMinor"),
  ADD CONSTRAINT platform_coupon_redemption_duration
    CHECK ("discountDurationCycles" = 1),
  ADD CONSTRAINT platform_coupon_redemption_hash
    CHECK ("termHash" ~ '^[a-f0-9]{64}$');

DROP TRIGGER platform_coupon_redemption_append_only
  ON public.platform_coupon_redemptions;

CREATE FUNCTION private.reject_coupon_redemption_terms_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF (to_jsonb(OLD) - 'status' - 'redeemedAt')
      IS DISTINCT FROM (to_jsonb(NEW) - 'status' - 'redeemedAt') THEN
    RAISE EXCEPTION 'Coupon redemption terms are immutable';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.reject_coupon_redemption_terms_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER platform_coupon_redemption_terms_immutable
BEFORE UPDATE ON public.platform_coupon_redemptions
FOR EACH ROW
EXECUTE FUNCTION private.reject_coupon_redemption_terms_mutation();

CREATE INDEX platform_coupon_redemption_subscription_idx
  ON public.platform_coupon_redemptions ("subscriptionId", "status");

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_ticket_id_clinic_key UNIQUE ("id", "clinicId");

ALTER TABLE public.support_ticket_replies
  DROP CONSTRAINT support_ticket_replies_ticket_fk,
  ADD COLUMN "senderRole" VARCHAR(16) NOT NULL,
  ADD COLUMN "idempotencyKey" VARCHAR(64) NOT NULL,
  ADD CONSTRAINT support_reply_ticket_clinic_fk
    FOREIGN KEY ("ticketId", "clinicId")
    REFERENCES public.support_tickets ("id", "clinicId")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT support_reply_sender_role
    CHECK ("senderRole" IN ('CUSTOMER', 'OPERATOR')),
  ADD CONSTRAINT support_reply_ticket_idempotency_key
    UNIQUE ("ticketId", "idempotencyKey");

COMMIT;
