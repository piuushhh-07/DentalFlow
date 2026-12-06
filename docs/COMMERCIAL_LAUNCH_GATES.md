# DentalFlow commercial launch gates

Evidence review: 2026-12-06. Baseline: master after PR #372.

**Decision: NO-GO for paid-clinic onboarding.** Green repository CI does not
establish hosted billing, recovery, migration or incident-response readiness.

## P0 — Hosted billing

The staging webhook Vercel project has zero environment variables visible
in the non-decrypted inventory and zero hidden production environment
variables. Read-only staging database counts show zero processed billing
webhook events and zero successful billing payments.

Owner action: configure staging-only DATABASE_URL, SUPABASE_CA_CERT,
RAZORPAY_KEY_ID (Test Mode), and RAZORPAY_WEBHOOK_SECRET directly in the
[dedicated Vercel project](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/settings/environment-variables).
Redeploy the reviewed staging receiver and register it in Razorpay Test Mode.
Never paste credentials into issues, chats or workflow logs.

Acceptance: run the existing staging billing walkthrough with a dedicated
synthetic owner and Test Mode credentials. Verify the card-free trial,
expiry, checkout, captured payment, authenticated webhook, payment history,
entitlements and cancellation. A configured endpoint or a successful
unsigned-request preflight alone is not a successful payment test.

## P0 — Production recovery and migrations

Read-only Prisma ledger comparison:

- Production: 53 completed migrations, zero unfinished.
- Staging: 59 completed migrations, zero unfinished.
- All completed production migration names appear in staging.

The six staging-only completed migration names are:

- `20261125100000_index_uncovered_foreign_keys`
- `20261125203000_revoke_billing_data_api_grants`
- `20261129100000_dentist_payout_payment_idempotency`
- `20261130100000_move_insurance_storage_authorizer_private`
- `20261203090000_track_provider_checkout_attempts`
- `20261203130000_card_free_trial_claims`

This comparison does not verify checksums or schema equivalence.
Before applying migrations, review the exact target, committed migration
inventory, checksums, schema and runtime compatibility; establish verified
backup coverage and an isolated restore plan, then obtain owner approval.

Synthetic restore and Storage authorization integration rehearsals passed
in PRs #364 and #365. These do not prove recoverability of actual
production backups or private Storage bytes.

Owner decisions: approved recovery owner, RPO, RTO, retention, operating
budget and isolated restore target. Verify actual backup configuration,
freshness and separate Storage recovery before opening the migration gate.
See [recovery issue #324](https://github.com/piuushhh-07/DentalFlow/issues/324)
and [Storage migration issue #329](https://github.com/piuushhh-07/DentalFlow/issues/329).

## P0 — Monitoring and incident response

The repository contains bounded liveness/readiness monitoring and a
synthetic alert-drill workflow. Alert receipt and on-call ownership remain
unverified. Review [issue #326](https://github.com/piuushhh-07/DentalFlow/issues/326)
and the production monitoring runbook. Obtain owner approval of the
responder and alert route, record a synthetic alert acknowledgement,
and complete an incident/rollback rehearsal.

## P1 — Security and final acceptance

Verify private insurance Storage authorization in production after approved
migration. Resolve leaked-password protection in
[issue #331](https://github.com/piuushhh-07/DentalFlow/issues/331), including
provider plan requirements and any owner-approved change. Complete a
synthetic end-to-end clinic walkthrough of onboarding, patients,
appointments, records, billing and access revocation.

## Evidence and change boundaries

- [Master CI after PR #372](https://github.com/piuushhh-07/DentalFlow/actions/runs/47654017410)
  completed successfully.
- [Synthetic database restore](https://github.com/piuushhh-07/DentalFlow/actions/runs/47537980477)
  and [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/47538639972)
  completed successfully at their respective revisions.
- Hosted evidence above is from read-only metadata and aggregate queries
  on 2026-12-06; no hosted mutations, secret decryption, live payments or
  production patient-data reads were performed.

Prioritize closure of these gates over optional feature additions. Do not
treat a repository PR merge or a synthetic local rehearsal as closure
of an owner-dependent hosted acceptance criterion.
