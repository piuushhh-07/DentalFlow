# DentalFlow commercial launch gates

Evidence reviewed through 13 December 2026, including the hosted staging
checks at master `91f85bc`.

**Decision: NO-GO for paid-clinic onboarding.** Green repository CI does not
establish hosted billing, recovery, migration or incident-response readiness.

## P0 — Hosted billing

On 13 December 2026 at 00:36:48 IST, the protected Preview at master
`74024f31` ([PR #485](https://github.com/piuushhh-07/DentalFlow/pull/485))
returned **6 of 6 plans verified** from the actual Razorpay Test Mode
catalogue, with the isolated database marker. Its database health check
returned HTTP 200. The [dedicated staging receiver deployment](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/CbyYU6sMrC3ZRAYJd3uEPrCf7ZZB)
is Ready at the same revision. These checks do not establish signed event
delivery, mandate authorization, cancellation or payment capture. A read-only
staging snapshot found two expired provider-linked checkout reservations;
their remote status was checked on the protected [PR #486 staging Preview](https://dental-flow-6idkj8vd4-piuushhh-07s-projects.vercel.app/staging/billing-walkthrough?verify=receiver).
Both returned terminal provider states with zero paid cycles; no non-terminal,
paid or unverified reservation was reported. The same hosted diagnostic
confirmed unsigned webhook rejection. No local reservation was changed.
Signed delivery and actual mandate authorization remain unverified.

On 2026-12-10 the [dedicated staging receiver](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/settings/environment-variables)
was Ready at [PR #385](https://github.com/piuushhh-07/DentalFlow/pull/385),
Vercel listed all four expected secret names, and the unsigned
[receiver preflight](../scripts/staging-webhook-preflight.ts) returned HTTP 400
with `Invalid webhook signature.` Razorpay registration, authenticated event
delivery and payment processing remain unverified. The 12 December read-only staging snapshot showed six saleable provider plan mappings, zero processed billing webhooks and zero successful billing payments.

Follow the [mandate-first Test Mode walkthrough](./E2E_STAGING_RUNBOOK.md#hosted-razorpay-test-mode-walkthrough)
using a reviewed mandate-first Preview, receiver revision and synthetic owners. Record the six
provider plan checks, processed mandate authorization, trial timing and
cancellation before the first fee. With separate approval to retain a test
mandate, verify the scheduled first charge and renewal against processed
webhooks and persisted payments. Track remaining failures and acceptance
criteria in [issue #387](https://github.com/piuushhh-07/DentalFlow/issues/387).

## P0 — Production recovery and migrations

| Hosted migration ledger | Completed | Pending | Unfinished |
| ----------------------- | --------: | ------: | ---------: |
| Staging                 |        70 |       0 |          0 |
| Production              |        53 |      17 |          0 |

On 13 December 2026, a fresh read-only ledger check at master `f81960d`
confirmed that production has the first 53 of 70 migration names and staging
has all 70, with no unfinished, duplicate completed or unexpected active
completed entries in either environment. The 17 pending production names
form a contiguous suffix. This name/status check does not refresh checksum
verification or prove schema equivalence.

The pending batch includes foreign-key indexes, billing grant revocation,
payout idempotency, private insurance Storage policies, checkout tracking,
trial claims and consent, billing notification tables, operator permissions
and audit, support tickets and notification receipts. Review lock duration,
constraint validation and dependency order before a separately approved
deployment. No production migration was run.

All completed production migration names appear in staging. The production batch includes the private insurance Storage authorization helper and the AutoPay, platform operator, support, and notification migrations. Of the 70 staging entries, 41 match the current Git files byte for byte and 28 match after accounting for LF and CRLF. Of the 53 production entries, two match byte for byte and 50 match after accounting for line endings. The remaining entry in both databases, `20261118170000_patient_lead_conversion`, matches historical revision `68cc3e9`. Both catalogs contain the `PatientLeadStatus.CONVERTED` enum value. Record this baseline alongside schema and runtime checks before a separately approved migration. [Migration issue #329](https://github.com/piuushhh-07/DentalFlow/issues/329)

The [synthetic archive restore](https://github.com/piuushhh-07/DentalFlow/actions/runs/48644314634) and [disposable Supabase integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/48644313876) passed on master after PR #457. Production backup freshness, an isolated restore from a production backup, and recovery of private Storage object bytes remain unverified.

Owner decisions: approved recovery owner, RPO, RTO, retention, operating
budget and isolated restore target. Verify actual backup configuration,
freshness and separate Storage recovery before opening the migration gate.
See [recovery issue #324](https://github.com/piuushhh-07/DentalFlow/issues/324)
and [Storage migration issue #329](https://github.com/piuushhh-07/DentalFlow/issues/329).

## P0 — Monitoring and incident response

Both public production health endpoints returned HTTP 200 on 12 December. The repository includes a health monitor and a synthetic alert-drill workflow. Alert receipt and on-call ownership remain
unverified. Review [issue #326](https://github.com/piuushhh-07/DentalFlow/issues/326)
and the production monitoring runbook. Obtain owner approval of the
responder and alert route, record a synthetic alert acknowledgement,
and complete an incident/rollback rehearsal.

## P1 — Security and final acceptance

Verify private insurance Storage authorization in production after approved
migration. Resolve leaked-password protection in
[issue #331](https://github.com/piuushhh-07/DentalFlow/issues/331), including
provider plan requirements and any owner-approved change. The hosted [staging E2E run](https://github.com/piuushhh-07/DentalFlow/actions/runs/48845797419) passed 16 checks with zero failures and one optional resource-mutation check skipped. It verified staff workspace access, platform-admin and patient-export denials, and anonymous portal access. Hosted mandate billing and full onboarding and access-revocation acceptance remain separate.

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

- [Master CI after PR #468](https://github.com/piuushhh-07/DentalFlow/actions/runs/48849958896) passed.
- [Synthetic database restore](https://github.com/piuushhh-07/DentalFlow/actions/runs/47537980477)
  and [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/47538639972)
  completed successfully at their respective revisions.

Prioritize closure of these gates over optional feature additions. Do not
treat a repository PR merge or a synthetic local rehearsal as closure
of an owner-dependent hosted acceptance criterion.
