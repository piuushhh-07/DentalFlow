BEGIN;

CREATE TYPE public."PlatformOperatorRole" AS ENUM ('VIEWER');

CREATE TABLE public.platform_operator_grants (
  "userId" UUID NOT NULL,
  "role" public."PlatformOperatorRole" NOT NULL,
  "grantedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMPTZ(6),
  CONSTRAINT "platform_operator_grants_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "platform_operator_grants_revocation_order"
    CHECK ("revokedAt" IS NULL OR "revokedAt" >= "grantedAt")
);

ALTER TABLE public.platform_operator_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.platform_operator_grants FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
