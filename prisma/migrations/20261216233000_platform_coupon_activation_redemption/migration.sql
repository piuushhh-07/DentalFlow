BEGIN;

CREATE TABLE public.platform_coupons (
  "id" UUID NOT NULL,
  "code" VARCHAR(32) NOT NULL,
  "version" INTEGER NOT NULL,
  "actorUserId" UUID NOT NULL,
  "planCodes" TEXT[] NOT NULL,
  "percent" INTEGER NOT NULL,
  "startsAt" TIMESTAMPTZ(6) NOT NULL,
  "endsAt" TIMESTAMPTZ(6) NOT NULL,
  "maxRedemptions" INTEGER NOT NULL,
  "firstSubscriptionOnly" BOOLEAN NOT NULL,
  "providerOfferId" VARCHAR(64) NOT NULL,
  "state" VARCHAR(16) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT platform_coupons_pkey PRIMARY KEY ("id"),
  CONSTRAINT platform_coupon_version_key UNIQUE ("code", "version"),
  CONSTRAINT platform_coupon_code_format CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{2,31}$'),
  CONSTRAINT platform_coupon_offer_format CHECK ("providerOfferId" ~ '^offer_[A-Za-z0-9]+$'),
  CONSTRAINT platform_coupon_discount CHECK ("percent" BETWEEN 1 AND 50),
  CONSTRAINT platform_coupon_cap CHECK ("maxRedemptions" BETWEEN 1 AND 10000),
  CONSTRAINT platform_coupon_state CHECK ("state" IN ('ACTIVE', 'RETIRED')),
  CONSTRAINT platform_coupon_window CHECK (
    "endsAt" > "startsAt"
    AND "endsAt" - "startsAt" <= interval '2160 hours'
  )
);

CREATE INDEX platform_coupon_visibility_idx
  ON public.platform_coupons ("state", "startsAt", "endsAt");

CREATE TABLE public.platform_coupon_redemptions (
  "id" UUID NOT NULL,
  "couponCode" VARCHAR(32) NOT NULL,
  "clinicId" UUID NOT NULL,
  "ownerUserId" UUID NOT NULL,
  "subscriptionId" UUID,
  "redemptionKey" VARCHAR(64) NOT NULL,
  "planCode" VARCHAR(64) NOT NULL,
  "originalMinor" INTEGER NOT NULL,
  "discountMinor" INTEGER NOT NULL,
  "providerOfferId" VARCHAR(64) NOT NULL,
  "status" VARCHAR(16) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "redeemedAt" TIMESTAMPTZ(6),
  CONSTRAINT platform_coupon_redemptions_pkey PRIMARY KEY ("id"),
  CONSTRAINT platform_coupon_redemptions_clinic_fk
    FOREIGN KEY ("clinicId") REFERENCES public.clinics ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT platform_coupon_clinic_once_key UNIQUE ("couponCode", "clinicId"),
  CONSTRAINT platform_coupon_redemption_key UNIQUE ("redemptionKey"),
  CONSTRAINT platform_coupon_redemption_amounts CHECK (
    "originalMinor" BETWEEN 1 AND 100000000
    AND "discountMinor" BETWEEN 1 AND "originalMinor"
  ),
  CONSTRAINT platform_coupon_redemption_status CHECK (
    "status" IN ('RESERVED', 'REDEEMED', 'RELEASED')
  )
);

CREATE INDEX platform_coupon_redemption_coupon_idx
  ON public.platform_coupon_redemptions ("couponCode", "status", "createdAt");
CREATE INDEX platform_coupon_redemption_clinic_idx
  ON public.platform_coupon_redemptions ("clinicId", "createdAt");

ALTER TABLE public.platform_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_coupon_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_coupons
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.platform_coupon_redemptions
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER platform_coupon_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.platform_coupons
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

CREATE TRIGGER platform_coupon_redemption_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.platform_coupon_redemptions
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

COMMIT;
