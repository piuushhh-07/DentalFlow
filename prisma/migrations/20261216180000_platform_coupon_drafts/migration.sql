BEGIN;

CREATE TABLE public.platform_coupon_drafts (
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
  "state" VARCHAR(16) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT platform_coupon_drafts_pkey PRIMARY KEY ("id"),
  CONSTRAINT platform_coupon_draft_version_key UNIQUE ("code", "version"),
  CONSTRAINT platform_coupon_draft_code CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{2,31}$'),
  CONSTRAINT platform_coupon_draft_state CHECK (
    ("version" = 1 AND "state" = 'DRAFT')
    OR ("version" = 2 AND "state" = 'RETIRED')
  ),
  CONSTRAINT platform_coupon_draft_plans CHECK (
    cardinality("planCodes") BETWEEN 1 AND 6
    AND array_position("planCodes", NULL) IS NULL
    AND "planCodes" <@ ARRAY[
      'STARTER_MONTHLY', 'STARTER_ANNUAL',
      'PROFESSIONAL_MONTHLY', 'PROFESSIONAL_ANNUAL',
      'CLINIC_PLUS_MONTHLY', 'CLINIC_PLUS_ANNUAL'
    ]::text[]
  ),
  CONSTRAINT platform_coupon_draft_discount CHECK ("percent" BETWEEN 1 AND 50),
  CONSTRAINT platform_coupon_draft_cap CHECK ("maxRedemptions" BETWEEN 1 AND 10000),
  CONSTRAINT platform_coupon_draft_window CHECK (
    "endsAt" > "startsAt"
    AND "endsAt" - "startsAt" <= interval '2160 hours'
  )
);

ALTER TABLE public.platform_coupon_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_coupon_drafts
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER platform_coupon_draft_append_only
BEFORE UPDATE OR DELETE OR TRUNCATE ON public.platform_coupon_drafts
FOR EACH STATEMENT
EXECUTE FUNCTION private.reject_platform_control_history_mutation();

COMMIT;
