BEGIN;
CREATE TABLE public.billing_trial_claims (
  "ownerId" UUID PRIMARY KEY,
  "clinicId" UUID NOT NULL UNIQUE,
  "claimedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE public.billing_trial_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.billing_trial_claims FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
