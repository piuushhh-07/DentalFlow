# DentalFlow commercial launch gates

Repository evidence review: 2026-12-06 at master after PR #383, with a staging receiver recheck on 2026-12-10. Recovery and monitoring observations are from the earlier review.

**Decision: NO-GO for paid-clinic onboarding.** Green repository CI does not
establish hosted billing, recovery, migration or incident-response readiness.

## P0 — Hosted billing

On 2026-12-10 the [dedicated staging receiver](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/settings/environment-variables)
was Ready at [PR #385](https://github.com/piuushhh-07/DentalFlow/pull/385),
Vercel listed all four expected secret names, and the unsigned
[receiver preflight](../scripts/staging-webhook-preflight.ts) returned HTTP 400
with `Invalid webhook signature.` Razorpay registration, authenticated event
delivery and payment processing remain unverified. The earlier read-only
database snapshot showed zero processed billing webhooks and zero successful
billing payments.

Follow the [mandate-first Test Mode walkthrough](./E2E_STAGING_RUNBOOK.md#hosted-razorpay-test-mode-walkthrough)
using a reviewed mandate-first Preview, receiver revision and synthetic owners. Record the six
provider plan checks, processed mandate authorization, trial timing and
cancellation before the first fee. With separate approval to retain a test
mandate, verify the scheduled first charge and renewal against processed
webhooks and persisted payments. Track remaining failures and acceptance
criteria in [issue #387](https://github.com/piuushhh-07/DentalFlow/issues/387).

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
3. Complete the mandate-first billing walkthrough, including cancellation before the first fee. Separately verify a scheduled first charge and renewal with their processed webhooks, and record termination evidence.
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
- Hosted evidence above is from the 2026-12-06 read-only snapshot and the
  2026-12-10 staging receiver metadata and unsigned preflight.

Prioritize closure of these gates over optional feature additions. Do not
treat a repository PR merge or a synthetic local rehearsal as closure
of an owner-dependent hosted acceptance criterion.
