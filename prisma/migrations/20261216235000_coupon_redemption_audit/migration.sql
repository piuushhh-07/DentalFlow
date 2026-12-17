BEGIN;

CREATE TABLE public.platform_coupon_redemption_transitions (
  "id" UUID NOT NULL,
  "redemptionId" UUID NOT NULL,
  "status" VARCHAR(16) NOT NULL,
  "source" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT platform_coupon_redemption_transitions_pkey PRIMARY KEY ("id"),
  CONSTRAINT platform_coupon_redemption_transition_fk
    FOREIGN KEY ("redemptionId")
    REFERENCES public.platform_coupon_redemptions ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT platform_coupon_redemption_transition_status
    CHECK ("status" IN ('RESERVED', 'REDEEMED', 'RELEASED')),
  CONSTRAINT platform_coupon_redemption_transition_source
    CHECK ("source" IN ('CHECKOUT_RESERVED', 'PROVIDER_CREATED', 'PROVIDER_REJECTED'))
);

CREATE INDEX platform_coupon_redemption_transition_time_idx
  ON public.platform_coupon_redemption_transitions ("redemptionId", "createdAt");

ALTER TABLE public.platform_coupon_redemption_transitions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_coupon_redemption_transitions
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER platform_coupon_redemption_transition_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.platform_coupon_redemption_transitions
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

COMMIT;
