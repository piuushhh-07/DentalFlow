-- Allow a scheduled first charge to be reserved before mandate authorization.
-- Preserve the original ordering requirement for all started trials.
-- An unstarted trial can never be in TRIALING status.
BEGIN;

ALTER TABLE "clinic_subscriptions"
  DROP CONSTRAINT "clinic_subscriptions_trial_dates_check",
  ADD CONSTRAINT "clinic_subscriptions_trial_dates_check"
  CHECK (
    "trialEndsAt" IS NULL
    OR (
      "trialStartedAt" IS NOT NULL
      AND "trialEndsAt" >= "trialStartedAt"
    )
    OR (
      "trialStartedAt" IS NULL
      AND "status" <> 'TRIALING'
      AND "checkoutExpiresAt" IS NOT NULL
      AND "trialEndsAt" = "checkoutExpiresAt" + INTERVAL '168 hours'
    )
  );

COMMIT;
