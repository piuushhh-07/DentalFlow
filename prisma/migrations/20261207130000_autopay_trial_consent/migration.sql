-- Persist the owner's versioned recurring-payment consent with the existing
-- one-trial-per-owner and one-trial-per-clinic claim. Existing claims remain valid.
ALTER TABLE "billing_trial_claims" ADD COLUMN "consent" JSONB;
