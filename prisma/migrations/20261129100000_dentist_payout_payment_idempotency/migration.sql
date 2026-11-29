ALTER TABLE "dentist_payout_payments"
  ADD COLUMN "idempotencyKey" UUID;

CREATE UNIQUE INDEX "dentist_payout_payments_clinicId_idempotencyKey_key"
  ON "dentist_payout_payments"("clinicId", "idempotencyKey");
