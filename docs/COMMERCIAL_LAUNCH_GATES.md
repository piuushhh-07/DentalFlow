# DentalFlow commercial launch gates

Repository evidence review: 2026-12-06. Baseline: master after PR #383. Hosted observations below are the earlier read-only snapshot, not a new hosted audit.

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

## Consolidated repository verification

- Billing hardening, PR #381: [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47686292897), [staging receiver CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47686292899) and [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/47686292940) passed. These cover synthetic charge handling, recovery, cancellation and webhook consistency, not hosted Razorpay settlement.
- Database and security, PR #382: [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47688509482) and [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/47688509562) passed. The latter verifies local migration checksums, 70 protected tables, and patient portal cancellation boundaries. Hosted checksums and production migration approval remain separate.
- Production reliability, PR #383: [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47689186713), [synthetic archive restore](https://github.com/piuushhh-07/DentalFlow/actions/runs/47689186709) and [production health monitor](https://github.com/piuushhh-07/DentalFlow/actions/runs/47689186753) passed. These do not establish actual backup freshness, object recovery or acknowledged incident alerts.

## Final acceptance sequence

1. Obtain a current, reviewed staging deployment and independently confirm its Supabase target and Test Mode payment credentials.
2. Run the guarded staging Playwright workflow against the dedicated synthetic clinic. Record passed, failed and skipped tests separately. The ordinary CI routing smoke is not a substitute for browser workflow testing.
3. Complete the hosted billing walkthrough, including successful captured payment and corresponding processed webhook. Verify renewal and termination evidence separately from scheduling.
4. Confirm recovery objectives, budget, backup freshness, private object recovery and approved restore evidence. Verify the production migration ledger and schema before obtaining explicit migration approval.
5. Confirm alert receipt, responder coverage, incident rehearsal and private Storage checks.
6. After approved production changes, verify deployment revision, health and the agreed acceptance evidence. The accountable owner records an explicit GO decision only after all mandatory gates are evidenced.

No checklist entry or repository merge alone authorizes live payment processing, production migrations, upgrades or patient-data transfers.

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
