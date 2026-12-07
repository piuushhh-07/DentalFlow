# Billing email delivery contract

The intent builders are pure and do not send email. Use only verified,
persisted clinic subscription and payment records as inputs.

- Resolve the current active, non-revoked owner and verified email on the
  server, within the same clinic. Never accept a recipient from a webhook or
  client.
- Reserve each intent key per recipient in a durable outbox with a unique
  constraint. The key is not itself a delivery guarantee.
- Recheck owner membership, payment status and reminder eligibility before
  sending. Do not send stale failures after successful recovery.
- Use a provider that supports idempotency and reconcile ambiguous outcomes
  before retrying. Bound retries and avoid logging email addresses or payloads.
- Record delivery status and provider reference, with a retention policy.
  Keep clinical data and card details out of notification content.
- Configure a verified sending domain, sender identity and reviewed public
  billing URL before enabling delivery. Default to disabled. Run synthetic
  staging acceptance first.

No production sender, schedule or credential is configured in this change.
Provider-mandated pre-debit notices are separate from DentalFlow reminders.
