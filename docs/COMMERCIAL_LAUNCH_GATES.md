# DentalFlow commercial launch gates

Repository and GitHub evidence reviewed through 21 December 2026 IST. The
hosted billing walkthrough below remains the separately reviewed 14 December
staging observation at `a32447b`; it is not evidence from the current checkout.

**Decision: NO-GO for paid-clinic onboarding.** Green repository CI does not
establish hosted billing, recovery, migration or incident-response readiness.

## Latest migration and recovery evidence — 21 December 2026

- The 80-migration manifest recalculated from committed Git blobs is
  `6eb2b1e6a9b123fbeb4cb88df57d107b0282c42b96b94889962856414e92b6f6`,
  matching the existing owner-reviewed repository pin. No pin update or
  migration-file change is required or made.
- The owner-supplied read-only ledger exports contain 72 staging rows (70
  applied, 2 rolled back) and 54 production rows (53 applied, 1 rolled back).
  There are 10 pending repository migrations in staging and 27 in production;
  neither export has an unfinished migration, unexpected record, duplicate
  completion or applied-after-gap sequence.
- Checksum diagnostics classify staging as 41 exact, 28 line-ending-only and
  1 reviewed historical checksum; production is 2 exact, 50 line-ending-only
  and 1 reviewed historical checksum. Neither has an unexplained mismatch.
  The strict checker remains blocked for both ledgers; these classifications
  do not authorize deployment or relax checksum enforcement. See the
  [migration approval report](./MIGRATION_APPROVAL_REPORT.md) and
  [manifest](./MIGRATION_MANIFEST.json).
- The owner reports an encrypted staging snapshot and isolated restore passed.
  No elapsed recovery measurements or independent evidence were supplied,
  and no production recovery drill is verified. The one-hour RPO, eight-hour
  RTO and 30-day recovery objectives therefore remain unproven.
- GitHub reports the production health-monitor and cadence workflows as
  active. Cadence run 26 failed closed at 09:40 UTC on 21 December with
  `completed_run_too_old`; its latest preceding successful health-monitor
  run was at 05:17 UTC. The next observed successful health check was at
  13:12 UTC. The checked-in health schedule is every 15 minutes and the
  cadence workflow is hourly. The cadence failure correctly records missing
  scheduled evidence; no code defect or owner-approved hosted configuration
  change was identified. Independent monitoring and schedule reliability
  remain unverified.
- Master CI run [#3707](https://github.com/piuushhh-07/DentalFlow/actions/runs/50864761108)
  passed at `01e0204c28417ca4bf73b2e6fda0784cdb698b87` on 21 December. This
  verifies repository checks at that commit only, not hosted readiness or
  the unmerged pull-request branches.
- No hosted migration, production configuration change, payment or paid
  infrastructure activation was performed.

## Hosted launch blocker review — 18 December 2026 IST

- [Combined master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/50326505851)
  passed at `e4be33d2` after PRs #605–#617. All thirteen PRs passed their
  applicable checks before merging.
- [Latest attempted production deployment](https://vercel.com/piuushhh-07s-projects/dental-flow/Gtw6vwGMQ4QZnfCp7sxxFNw5GNQ7)
  failed closed at the hosted schema gate. The active deployment at
  `bbe807a` remains Ready; at 21:02 IST both public health probes returned
  fresh HTTP 200. Do not bypass the gate or route traffic to an incompatible build.
- Read-only catalog inspection confirmed 80 repository migrations, 53
  completed in production and 70 in staging: 27 and 10 pending,
  respectively. Neither ledger has an unfinished migration. Both
  environments have one private bucket and zero stored objects, no observed
  persisted billing events or billing-payment rows, and no clinic-access
  ledger, coupon tables or support-reply tables. The earlier checksum
  classification remains a separate strict-gate blocker; no ledger was altered.
- The production cadence watchdog correctly failed with stale scheduled
  evidence. The off-peak health-monitor schedule preserves the same
  interval; independent monitoring and escalation remain unverified.
- The staging-only GitHub evidence environment is restricted to `master`
  (one allowed branch, no allowed tags). At the initial review its secret
  was missing. The later successful rotation and no-event diagnostic are
  recorded in the hosted billing section below; actual delivery is open.
- Supabase Security Advisor still flags leaked-password protection in
  both projects. The provider's
  [password security documentation](https://supabase.com/docs/guides/auth/password-security)
  limits native leaked-password protection to Pro and above. Keep
  the provider control open until configured and tested.

### Ordered hosted rollout

1. Keep registration, live payments, and commercial activation closed.
   Preserve the currently healthy deployment and review rollback compatibility.
2. Use only an owner-controlled encrypted off-site backup destination
   with independent key custody, documented access and retention, and an
   isolated recovery target. The Free plan does not itself establish
   recovery at one-hour RPO, eight-hour RTO or 30-day retention. The
   [Supabase backup guide](https://supabase.com/docs/guides/platform/backups)
   distinguishes database backup from Storage file recovery. An empty
   hosted bucket cannot prove file recovery. No patient-data export,
   transfer or paid resource has been performed.
3. Reconcile the historical checksums through explicit reviewed change
   control, not by modifying the migration ledger to satisfy a check.
   Rehearse all pending migrations on a populated isolated copy of the
   reviewed schema. Inspect normal index build locks, replacement of
   the insurance authorization function and Storage policies, changed
   subscription constraints, and the forward commercial migration that
   explicitly refuses populated coupon-redemption/support-reply tables.
   Stop on any unexpected data or schema. Do not delete rows to make
   a migration succeed.
4. Obtain separate approval for the actual migration after validated
   recovery and staging acceptance. Apply only through the reviewed
   ordered workflow, verify every completed digest and authorization
   object, then deploy the exact reviewed release. Test revoked and
   foreign-role denial and recheck billing, Storage and clinic access.
5. Coordinate Test Mode signing-secret configuration across Razorpay,
   the dedicated staging receiver, and protected GitHub evidence
   environment. Run the no-event signature diagnostic before actual
   signed delivery and approved retained-mandate evidence. Do not store
   secrets in this document.
6. Obtain qualified policy sign-off, verify scheduled alert receipt,
   backup responder coverage, and complete current hosted acceptance
   on the reviewed release before an explicit go/no-go decision.

**Decision remains NO-GO.** The complete repository checks and synthetic
restoration are evidence of code quality, not permission to migrate or
commercially onboard patients.

## Hosted schema gate — 16 December 2026

Read-only Supabase catalog checks found 53 completed production migrations
and 70 in staging, against 73 files on PR #517. Neither database has the
clinic access ledger, feature-flag transitions or campaign revisions.
Deploying the new access checks before the schema is ready risks interrupting
clinic and public-booking access.

The release adds a read-only Vercel build preflight that requires the exact
completed migration ledger and the required tables and append-only trigger.
A missing runtime connection, unreadable ledger, checksum mismatch or
missing schema blocks the hosted build. Local builds and disposable CI do
not connect through this gate. No suspension fallback is introduced.
The gate also verifies the exact reviewed Vercel project identity, Supabase
runtime database target and (for the main app) Auth origin before any
connection. A main Preview must use staging; a main Production build must
use production; the dedicated staging webhook receiver must always use
staging even when Vercel labels its environment Production. Require system
environment variables to be exposed. The gate reads the ledger and schema
in a single read-only transaction. It does not apply migrations or establish
complete schema integrity.

Keep the PR in draft until a reviewed rollout is agreed. The existing
migration workflow runs only on master with explicit approval; the
migration-first release sequence must account for this and preserve the
current healthy deployment. Recovery, checksum review and owner approval
remain mandatory. No hosted configuration or database records were changed.

## Release backlog

This is the working list for [roadmap #387](https://github.com/piuushhh-07/DentalFlow/issues/387), last reviewed against master at `5d48ceab`. Each item is open until its acceptance evidence is linked. P0 covers commercial blockers. P1 covers the remaining product scope and growth checks. Work on independent items while external decisions are pending. Keep the application on its existing plans and keep registration closed until explicitly approved.

### P0 · Billing, safety and launch

1. **Signed delivery.** Match a Razorpay Test Mode delivery result to the dedicated staging receiver, a successful signature check, one processed event and the correct subscription. Resolve the HTTP 400s below. Prove retry idempotency and reject unsigned requests.
2. **AutoPay lifecycle.** Keep a row per plan and interval. Verify consent, eligibility, delayed charge, seven days of access, cancellation and preserved data. With separate permission to retain a test mandate, match first capture and renewal to distinct provider payments, billing history and entitlement dates. Disclose unsupported test paths.
3. **Plan changes and payment recovery.** Exercise eligible upgrades, scheduled downgrades, payment-method restrictions, period-end cancellation, failed renewal, reminders, grace, expiry and recovery. Reconcile records and downloads against the provider. Require duplicate, stale and cross-clinic requests to leave access and revenue unchanged.
4. **Recovery.** Approve the off-site destination, isolation and cost before any transfer. Prove encrypted database and private object recovery together from independent copies. Measure data loss ≤1 hour, service restoration ≤8 hours and retained coverage ≥30 days. [Recovery procedure](./DISASTER_RECOVERY_RUNBOOK.md)
5. **Migrations and private files.** Review both historical ledgers, resolve the strict deployment block through reviewed change control, verify lock and fallback plans and obtain separate approval after recovery. Apply the outstanding migrations (currently 54–80 in production) in order. Recheck digests, grants, private Storage access and immediate denial for a revoked user. Never patch checksums to pass a check.
6. **Account and tenant security.** Verify email confirmation, safe redirects, reset, leaked-password protection, rate limits, concurrent sign-in, invitations and revocation. Exercise each module with owner, staff, revoked and foreign sessions, including server-side plan limits and export boundaries. Require a current [dependency audit](./DEPENDENCY_SECURITY_AUDIT.md) and sanitized logs.
7. **Monitoring and incident response.** Prove scheduled cadence and missed-run detection, primary and backup escalation and dependency signals for Auth, Storage, database pool, billing, email and jobs. Time an isolated rollback, verify access and billing, then review clinic communications. [Current evidence](./PRODUCTION_MONITORING_RUNBOOK.md#coverage-check-on-14-december-2026)
8. **Platform access.** The existing [operator controls](./PLATFORM_ADMIN_ACCESS.md) enforce grants, MFA and audit checks. Complete dedicated sign-in, enrollment, challenge and recovery. Prove least privilege, immediate revocation and denial on audit failure. A clinic role alone must never confer operator access.
9. **Owner onboarding.** Verify registration through explicit authorization, a personalized welcome and resumable dentist and chair setup. Allow dashboard access without creating patients or appointments. Test optional first visit, staff and public booking steps, later resumption and revoked access on desktop and mobile.
10. **Publication and infrastructure.** Obtain [policy review](./LEGAL_PUBLICATION.md) for privacy, terms, refunds, cancellation, retention, export and tax treatment. Verify domain, branded mail, contact routes, production billing safeguards and a costed Vercel and Supabase upgrade and rollback plan. Obtain approval before changing any hosted setting.
11. **Final acceptance.** Run the [hosted sequence](#final-acceptance-sequence) on one reviewed release with no skipped mandatory cases. Attach current CI, deployment, monitoring, recovery and hosted evidence. Require explicit owner decisions for live payments and real clinic onboarding.

### P1 · Remaining product and capacity checks

12. **Operator workspace.** Extend the clinic directory and existing support queue with advanced filters, controlled suspension and reactivation, billing reconciliation and audited ticket replies. Require scoped reasons, confirmation, least privilege and verified outcomes without patient access, impersonation or entitlement overrides. Clinic suspension/reactivation is implemented in the local checkout with dedicated operator gating and cross-surface enforcement; disposable integration and hosted acceptance remain open. A bounded local report now compares successful INR payment rows with processed, sanitized charge-event records; it is not provider reconciliation. Audited ticket status transitions and in-app replies are implemented; hosted support acceptance and external delivery remain open.
13. **Business reporting.** Reconcile receipts, recurring revenue, ARR, churn, trial conversion and onboarding steps against known cohorts and provider totals. Preserve estimates as estimates. Verify permission-scoped, audited exports without clinical fields. Existing reports retain explicit estimate labels; the new local payment/event cross-check only detects discrepancies inside DentalFlow's stored ledgers and does not close provider reconciliation.
14. **Commercial controls.** Test versioned plan changes, promotions and coupon eligibility, platform announcements and feature flags with safe defaults, expiry, tenant scope, audit and rollback. Preserve existing prices and accepted mandates. Clinic-scoped, expiring feature flags and informational platform campaigns are implemented in the local checkout; discount/coupon controls, hosted migration and hosted acceptance remain open.
15. **Guidance and help.** Verify saved progress, next steps, restartable tutorials, contextual help, completion feedback, isolated demo data, searchable guides, FAQs, release notes and support conversations. Verify welcome and billing delivery, notification preferences and failure handling with approved test recipients only. The local clinic guide now also tracks optional working-hours configuration. [Email delivery](./BILLING_EMAIL_DELIVERY.md)
16. **Workspace quality.** Audit dashboard, navigation, search, billing, settings and each clinic workflow across mobile, tablet and desktop. Verify loading, empty, error and success states, keyboard focus, accessible forms and tables, and contrast in supported themes.
17. **Capacity.** Profile isolated synthetic workloads at 10, 100, 1,000 and 10,000 clinics in stages. At each step record concurrency, tenant isolation, p95 latency, errors, pool waits, query plans, costs and stop thresholds before scaling up. Tune indexes, pagination and caching only against measured bottlenecks.

### Measured disposable SQL capacity — 18 December 2026 IST

[Benchmark run 50143993295](https://github.com/piuushhh-07/DentalFlow/actions/runs/50143993295)
passed on PR #587 (head `de7752b`, merged as `82d5d89`).

| Clinics | Completed operations | Unique clinics | Errors | p95 operation (ms) | p95 pool wait (ms) |
| ------- | -------------------- | -------------- | ------ | ------------------ | ------------------ |
| 10      | 128                  | 10             | 0      | 7.67               | 5.36               |
| 100     | 128                  | 100            | 0      | 4.50               | 2.70               |
| 1,000   | 1,000                | 1,000          | 0      | 2.95               | 1.54               |
| 10,000  | 10,000               | 10,000         | 0      | 2.33               | 1.18               |

The disposable PostgreSQL fixture used eight workers, four pooled
connections, 20 patients and 10 appointments per clinic. Each operation
checked scoped patient and appointment queries and denied a foreign patient
lookup. These are measured SQL results, not hosted application latency,
simultaneous clinic usage, production cost or proof of supported capacity.
Gate 17 stays open pending hosted workloads and cost evidence.

### Support reply notices — repository implementation

The clinic notification feed includes a bounded, requester-only notice when
an operator replies. It selects only the reply reference, ticket reference
and timestamp; it never selects reply bodies or operator identities. A
distinct `support-reply:` key supports idempotent read receipts without
colliding with status-transition notification keys. The forward migration
expands the receipt check constraint while preserving existing receipts and
private table privileges. No hosted migration or external message is sent.

### Evidence at the reviewed revision

- **Repository and disposable tests.** [Master CI for #510](https://github.com/piuushhh-07/DentalFlow/actions/runs/49318448999) passed 540 unit, 17 routing, three billing browser and seven public-site checks. [Disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/49318448990) passed 49 integration tests and one browser journey with no skips. It covered sign-in, one clinic, six displayed prices, unpaid access, staff denial on subscription records and immediate revocation in the same session.
- **Production observation.** [Vercel](https://vercel.com/piuushhh-07s-projects/dental-flow/FrUYa7yyT35NQoURHyMuZ4eZ7PjL) was Ready at the reviewed revision. At 20:42 IST both health checks passed. Public pricing showed three plans, registration was closed, and the terms, privacy and refund pages still showed review status.
- **Capacity snapshot.** At 20:39 IST the read-only database sample showed 5 of 60 client connections in production and 7 of 60 in staging, one active on each, no lock waits and no invalid indexes. Of statement groups with at least 20 calls, 2 of 82 in production and 3 of 231 in staging averaged at least 100 ms. These aggregates include multiple roles. They establish neither pool headroom under load nor a supported clinic count.
- **Clinic access change — local checkout.** The clinic directory now offers confirmation- and reason-required suspension/reactivation with a separately allowlisted AAL2 operator, a locked/version-checked append-only ledger, and checks for clinic authorization, public booking, patient portal, private insurance Storage and WhatsApp reminders. The reminder worker rechecks current suspension state immediately before provider delivery. Billing and support remain available; records and subscriptions are preserved. Local verification passed 558 unit/security tests, TypeScript, Prisma validation, changed-file formatting, lint with eight existing warnings and the production build. The disposable integration diagnostic could not complete its read-only database probe because the configured test endpoint presented a self-signed TLS certificate chain. TLS validation was not weakened; no migration or hosted setting was changed. The new migration and hosted operator/behavior acceptance remain blocking. Keep clinic access-management flags disabled.
- **Guided setup — local checkout.** The resumable clinic guide now surfaces saved working hours as an optional checklist item with a direct route to clinic settings. It does not alter required setup completion or require patient/appointment creation. Six focused progress tests, TypeScript, changed-file formatting and the production build pass; lint passes with eight existing warnings. Hosted onboarding/mobile acceptance remains open.
- **Commercial controls — local checkout, commit `52c3e420`.** Clinic-scoped `CLINIC_SETUP_GUIDANCE` and `PLATFORM_CAMPAIGNS` flags default off, require a viewer grant plus separate AAL2 operator allowlist, use expiry/reason checks and append-only versioned history. The setup flag controls an optional contextual tip without hiding the existing checklist. Platform announcements and informational promotions can be scheduled and cancelled; they cannot change pricing or billing, and clinics see them only while their campaign flag is active. Final local verification: 571/571 unit/security tests, Prisma validation, TypeScript, targeted formatting, ESLint (8 existing warnings, no errors) and production build passed. Full-repository `format:check` remains blocked by pre-existing formatting failures and an unrelated untracked malformed HTML download; changed files pass targeted formatting. Hosted migration/authorization/expiry/rollback acceptance remains open. All activation gates remain disabled.
- **Recurring coupon evidence — local checkout, PR #651.** First-period recurring estimates now count a discounted payment only when the matching clinic, subscription, plan, immutable coupon revision and one-cycle redeemed terms are unambiguous. Competing redemptions, prior payments and reserved-only redemptions remain excluded, while later periods use contracted recurring prices. Local verification passed the focused 4/4 estimate tests, Prisma validation, TypeScript and changed-file formatting; lint passed with the existing eight warnings and no errors. The production build passed with the hosted schema gate skipped and a localhost-only placeholder. PR CI and guarded disposable integration passed; provider reconciliation and hosted acceptance remain open.
- **Support reply privacy and lint cleanup — local checkout.** The platform support queue now selects only `OPERATOR` replies and excludes customer-authored reply copy from this operator surface. A focused 7/7 support-queue test suite passes. React effect cleanup removed the eight existing lint warnings while preserving effect behavior, and Prisma validation plus TypeScript pass. No migration or hosted configuration changed.
- **Production monitor retry hardening — local checkout.** The production-monitor cadence now retries only bounded transient GitHub inventory failures (429, 5xx and transport exceptions), uses no more than three attempts, preserves definitive 4xx and stale/failed/unavailable classification, and does not log private transport details. The focused 23/23 production monitor suite passes. Hosted GitHub scheduler delivery and alert acknowledgement remain external blockers.
- **Billing reconciliation window correction — local checkout.** Stored payment and processed `subscription.charged` reconciliation now restricts webhook-event matching to the same bounded 30-day report window as payment rows. This prevents an older or later event from incorrectly satisfying a current-window payment match. The focused 3/3 reconciliation tests pass; provider API reconciliation remains external.
- **Final browser responsive verification — local checkout.** A dedicated Playwright browser configuration now executes the existing checkout, onboarding, help, product-demo, mobile navigation and workspace-header suites. The final run passed 9/9 tests, including 375px onboarding and 320–1280px navigation/header checks. No accessibility, tenant, payment or hosted migration behavior was changed.
- **Feature freeze evidence — current review.** Navigation and header checks also passed at 1440px. Independent checks on the local migration-fix branch passed 29/29 targeted migration tests, 745/745 full unit tests, 9/9 browser tests, TypeScript, ESLint with zero warnings, Prisma validation/generation, dependency audit with zero findings, Prettier and production build. Master CI run #3707 passed at `01e0204c`; follow-up documentation and test branches are not merged and do not represent new master CI evidence. The five hosted migration-gate fixture failures were caused by Windows CRLF working-tree bytes diverging from LF Git blobs, not by an invalid owner-reviewed pin. A fix is pushed for review and keeps strict checks intact. The owner-reviewed pin remains unchanged. Hosted migration approval, Razorpay provider verification, monitored alert acknowledgement and production rollout remain open.
- **Stored billing reconciliation and unified operator history — local checkout, 15 December 2026.** The receipt report compares successful local INR payment rows against processed sanitized `subscription.charged` webhook records for a bounded 30-day window, matching payment ID, amount, currency, subscription and invoice. It reports aggregate matches, missing records and field discrepancies; it never contacts Razorpay and is not independent provider evidence. The protected audit view combines access decisions with immutable clinic-access and support transitions. Commercial flag/campaign rows are queried only behind a separate explicit setting after the commercial-controls migration is deployed. The view omits ticket bodies, campaign copy and clinical data. Final local verification passed 578/578 tests, Prisma validation, TypeScript, lint (eight existing warnings and no errors), changed-file formatting and the production build. The read-only disposable integration diagnostic reached the configured pooler but Prisma rejected its self-signed TLS chain before querying; TLS checks were not weakened. No production data, migration, hosted setting or payment was changed. Hosted migration, provider reconciliation, support replies and operator acceptance remain open.
- **Billing transition consistency — local checkout.** A definitive Razorpay rejection of a scheduled plan change now releases only the still-matching local reservation; ambiguous provider/network outcomes retain it for reconciliation. Cycle-end cancellation now requires Razorpay to confirm `has_scheduled_changes`, `schedule_change_at=cycle_end`, and matching scheduled/current period-end timestamps before the local cancellation is persisted. A premature `cancelled` response or missing/mismatched schedule confirmation fails closed, preserving paid access. This follows the documented [Razorpay cancellation response](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/) and its rule that cycle-end cancellation does not change status until the period ends. Regression tests cover definitive rejection, ambiguous failure, missing or premature provider confirmation, conflicting local writes and failed persistence. Local verification passed 580/580 tests, Prisma validation, TypeScript, changed-file formatting, lint (eight pre-existing warnings, no errors) and production build. These checks do not replace provider-backed lifecycle or hosted acceptance; signed delivery, real Test Mode cycle-end response semantics, and hosted acceptance remain open.
- **Branch capacity — local checkout.** Adding a clinic to a group now checks the acting clinic's subscription inside the existing serializable transaction, requiring `multiBranchManagement` and enforcing `maxBranches`; plan-limit and unavailable-feature outcomes are shown explicitly. This uses the acting clinic's plan because `ClinicGroup` has no designated billing clinic. Existing group membership, reporting, removal and dissolution are unchanged, and no plan version or production data was modified. Current commercial configurations all set `multiBranchManagement=false` and `maxBranches=1`, so additional branch additions are intentionally denied under those configured entitlements; existing groups remain intact. Three focused entitlement tests and the full 583-test suite, Prisma validation, TypeScript, full lint (eight pre-existing warnings), production build and Prettier checks for the new helper/test, page copy and tracker passed. The pre-existing formatting in `clinic-groups/actions.ts` was preserved to avoid unrelated reformatting. Hosted acceptance remains open.

## Read-only hosted migration reconciliation — 18 December 2026 IST

Compared the production and staging migration ledgers against all 79 migration
names on master at `d3f214bc`. The 70 distinct completed migration SQL files
were fetched as exact bytes and evaluated with the repository's existing
`assessMigrationLedger` and `classifyMigrationChecksums` functions.

| Environment | Completed | Pending | Exact | Line endings only | Reviewed historical | Unexplained |
| ----------- | --------- | ------- | ----- | ----------------- | ------------------- | ----------- |
| Production  | 53        | 26      | 2     | 50                | 1                   | 0           |
| Staging     | 70        | 9       | 41    | 28                | 1                   | 0           |

Neither ledger had unexpected names, unfinished entries, duplicate
completions or applied migrations after a gap. The sole historical entry is
`20261118170000_patient_lead_conversion`. Both strict gates remain blocked
(51 production and 29 staging checksum mismatches); classification is not
authorization to alter the ledger. No SQL changes, repairs, migrations or
hosted settings were made. The normal staging migration workflow no longer
includes the obsolete historical repair option. Any future exceptional
repair requires separately reviewed change control, recovery evidence and
explicit approval.

## Repository evidence update — 17 December 2026 IST

The earlier observations below are historical. Master at `fcdac864`
contains 79 migration files. The last observed hosted ledgers (53 production,
70 staging) have not been rechecked; if unchanged, 26 and 9 migrations
respectively remain unapplied. These counts do not authorize migration.

- [#544](https://github.com/piuushhh-07/DentalFlow/pull/544) passed measured
  synthetic query tests at 10, 100, 1,000 and 10,000 clinics. This was a bounded
  local SQL workload, not hosted throughput or a supported clinic count.
- [#545](https://github.com/piuushhh-07/DentalFlow/pull/545) passed disposable
  integration and restore checks for coupon history protections.
- [#547](https://github.com/piuushhh-07/DentalFlow/pull/547) added the
  secret-matching probe; its hosted dispatch and provider delivery are unverified.
- [#548](https://github.com/piuushhh-07/DentalFlow/pull/548) strengthened invoice
  and refund evidence; [#549](https://github.com/piuushhh-07/DentalFlow/pull/549)
  passed integration for reconciliation window boundaries.
- [#550](https://github.com/piuushhh-07/DentalFlow/pull/550) passed checkout
  recovery checks. [#551](https://github.com/piuushhh-07/DentalFlow/pull/551)
  strengthens the active mandate and paid-access evidence requirements.
- [#552](https://github.com/piuushhh-07/DentalFlow/pull/552) passed staging target
  validation and receiver verification.
- [#553](https://github.com/piuushhh-07/DentalFlow/pull/553) and
  [#554](https://github.com/piuushhh-07/DentalFlow/pull/554) improve support
  conversation visibility and optional onboarding progress.
- [#555](https://github.com/piuushhh-07/DentalFlow/pull/555) detects stalled
  scheduled monitoring runs; independent alert delivery and rollback remain open.

All five PRs #551–#555 passed their applicable PR checks and merged. Combined
master validation and cadence checks were still pending at this review.
None of these changes closes a hosted acceptance package by itself.

**Next owner-dependent decisions:** complete actual signed Test Mode delivery;
approve a retained synthetic mandate
for actual first-charge and renewal evidence; approve isolated encrypted
recovery destination and cost; separately approve migration reconciliation
and deployment only after recovery evidence; review legal policies and
production infrastructure. Keep registration closed and live payments off.

## P0 — Hosted billing

### Signing-secret diagnostic

The manually approved **Staging webhook signing-secret check** workflow uses
the separately configured Test Mode webhook secret in the
`billing-staging-evidence` environment. It first sends an invalid signature
and then a matching HMAC over an empty JSON object. Neither request includes
an event ID. The receiver must reject the first at signature verification and
the second at event-ID validation, before processing or storing an event.

A mismatch is a configuration finding, not proof of a provider delivery
failure. Configure the same reviewed Test Mode webhook signing secret through
the approved secret-management process; never copy it into logs or a PR.
A successful diagnostic confirms only agreement with the deployed receiver.
Actual Razorpay signed delivery, event processing, scheduled charges and
renewals remain separate launch requirements.

### Hosted diagnostic result — 18 December 2026 IST

[Signing-secret diagnostic #1](https://github.com/piuushhh-07/DentalFlow/actions/runs/50251750879)
failed on master `1f71908` before a network request: the protected
`billing-staging-evidence` environment lacked `RAZORPAY_WEBHOOK_SECRET`.

After authenticated Test Mode access and owner-authorized rotation on
18 December, the new signing secret was saved in the restricted GitHub
evidence environment, the dedicated staging receiver, and the enabled
Razorpay Test Mode webhook. All ten existing subscription events and the
receiver URL were preserved. The
[receiver redeployment](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/2UwaZC9wZnmJAwJEdDpswv9kVqc1)
was Ready before the Razorpay change. No live payment configuration was changed.

[Signing-secret diagnostic #2](https://github.com/piuushhh-07/DentalFlow/actions/runs/50357069897)
passed on master `c541c728`: the invalid signature and matching-signature
no-event probes behaved as expected. The job reported that the staging signing
secret matched and no event was submitted. This closes the missing-secret
configuration diagnostic only. It does not prove a fresh Razorpay-origin
delivery, retry idempotency, a processed event, mandate authorization, a
scheduled first charge, or renewal. Historical provider retries may still
require the original signing secret; do not treat old retries as current
evidence. No event, mandate, or payment was created. Keep the hosted delivery
gate open.

### Exact delivery acceptance

Fresh read-only catalog and aggregate checks after #565 found 53 completed
production migrations, 70 staging migrations, no unfinished migration rows,
and zero persisted staging billing webhook events. With 79 repository
migrations, 26 production and 9 staging files remain unapplied. The master
validation check passed; its scheduled-monitor cadence check reported stale.
These observations do not authorize database changes.

For the signed-delivery gate, record an actual Test Mode authorization
delivery from the Razorpay dashboard to the dedicated staging receiver.
After confirming the dashboard HTTP success, run **Guarded Staging Signed
Delivery Evidence** on master with the exact authorization event ID and the
approved synthetic owner configured in the existing protected evidence
environment. The workflow checks unsigned and signing-secret controls without
an event ID, a processed authorization row and the matching local trial start
and provider mandate. It never creates a subscription or submits a valid event.
Attach the dashboard delivery result separately; database evidence alone
cannot establish provider provenance. Verify a provider retry preserves the
same processed event and trial start. Do not paste keys, raw payloads or
clinical data into the issue. Keep this gate open until the actual evidence
is reviewed.

### Starter monthly · 14 December 2026 · Razorpay Test Mode

The [protected Preview at #494](https://dental-flow-1l5evo9mi-piuushhh-07s-projects.vercel.app/staging/billing-walkthrough)
verified all six provider plans and rejected the unsigned receiver probe.
One fresh synthetic owner registered a clinic and landed on required billing.
Both billing intervals showed the expected prices. Authorization required
explicit consent. Only Starter monthly went through provider checkout.

| Check        | Observation (IST)                                                                                                                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trial        | **Refresh authorization status** verified the mandate via a server-side provider lookup. The dashboard showed seven days remaining at 12:02:30 on 14 December.                                                                                     |
| Terms        | The saved consent matched ₹499 monthly and a scheduled first fee of 12:12:47 on 21 December. Checkout displayed a separate ₹5 test verification.                                                                                                   |
| Cancellation | DentalFlow confirmed immediate cancellation at 12:03:38 on 14 December. The provider page no longer accepted payment. The clinic and claim remained, the dashboard redirected to billing, and no second trial was offered.                         |
| Persistence  | The [read-only recheck](../scripts/staging-cancellation-evidence.sql) matched the terms and pre-fee cancellation, with zero subscription payments and zero stored cancellation events at 12:12 IST. No processed authorization event was observed. |

The [staging receiver's CDN request logs](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/logs)
showed repeated HTTP 400 responses. At 12:03:40 IST the firewall allowed a
POST with user agent `Razorpay-Webhook/v1` to the webhook function, which
returned HTTP 400. This was separate from the earlier unsigned probe. The
logs at revision `74024f31` did not identify the rejection reason. Neither
the user agent nor the timestamp proves authenticity or event type.

Two later allowed requests on the earlier receiver returned HTTP 400 at 14:53 and 14:54 IST. The [receiver with rejection diagnostics](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/FjUae2s9BWtW8gpDJSy2RjGLfGQT) was Ready at `339cc52` from 15:13 IST. No signed retry was confirmed on that build. Log retention limits the observation window. At 20:53 IST the staging recheck still showed a matching cancellation before the first fee, no payment rows for the trial and no events in the webhook table.

The protected [Test Mode catalogue check](https://dental-flow-1l5evo9mi-piuushhh-07s-projects.vercel.app/staging/billing-walkthrough?verify=plans) verified all six mappings at 20:38 IST. The following table separates provider terms from actual transaction evidence as of that review.

| Plan         | Interval | Verified price | Authorization and trial | Cancellation                       | First fee and renewal |
| ------------ | -------- | -------------: | ----------------------- | ---------------------------------- | --------------------- |
| Starter      | Monthly  |           ₹499 | Verified by lookup      | Confirmed before fee, webhook open | Separate test needed  |
| Starter      | Yearly   |         ₹4,999 | Open                    | Open                               | Open                  |
| Professional | Monthly  |           ₹999 | Open                    | Open                               | Open                  |
| Professional | Yearly   |         ₹9,999 | Open                    | Open                               | Open                  |
| Clinic Plus  | Monthly  |         ₹1,499 | Open                    | Open                               | Open                  |
| Clinic Plus  | Yearly   |        ₹14,999 | Open                    | Open                               | Open                  |

**Partial pass.** Signed cancellation delivery is still open. Review the
Test Mode delivery result for this attempt and [recheck the same trial](./E2E_STAGING_RUNBOOK.md#recheck-a-cancelled-trial).
Do not start another checkout to diagnose delivery. First charge and renewal
require a separate, explicitly approved retained Test Mode mandate and a
supported test method that lasts through the schedule.

### Earlier checks

On 13 December 2026 at 02:03:31 IST, the [reviewed staging Preview at
PR #494](https://dental-flow-1l5evo9mi-piuushhh-07s-projects.vercel.app/staging/billing-walkthrough)
was Ready, its database health endpoint returned HTTP 200, and its protected
read-only diagnostics returned 6 of 6 Razorpay Test Mode plans verified,
unsigned webhook rejection, and two terminal expired reservations with zero
paid cycles (zero nonterminal, paid or unverified lookups). A separate
read-only staging database query found six saleable mapped plans, zero
processed webhook events, zero successful payments, zero provider-linked
trials and two expired pending provider-linked reservations. The updated
Preview includes owner-initiated expired reservation reconciliation
([PR #492](https://github.com/piuushhh-07/DentalFlow/pull/492)); neither
reservation was changed during this review. The two outstanding reservations
must not be counted as accepted mandates or completed cancellation tests.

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
Signed delivery and mandate authorization were unverified at that time.

On 2026-12-10 the [dedicated staging receiver](https://vercel.com/piuushhh-07s-projects/dentalflow-staging-webhook/settings/environment-variables)
was Ready at [PR #385](https://github.com/piuushhh-07/DentalFlow/pull/385),
Vercel listed all four expected secret names, and the unsigned
[receiver preflight](../scripts/staging-webhook-preflight.ts) returned HTTP 400
with `Invalid webhook signature.` Razorpay registration, authenticated event
delivery and payment processing were unverified then. The 12 December read-only staging snapshot showed six saleable provider plan mappings, zero processed billing webhooks and zero successful billing payments.

Follow the [mandate-first Test Mode walkthrough](./E2E_STAGING_RUNBOOK.md#hosted-razorpay-test-mode-walkthrough)
using a reviewed mandate-first Preview, receiver revision and synthetic owners. Record the six
provider plan checks, processed mandate authorization, trial timing and
cancellation before the first fee. With separate approval to retain a test
mandate, verify the scheduled first charge and renewal against processed
webhooks and persisted payments. Track remaining failures and acceptance
criteria in [issue #387](https://github.com/piuushhh-07/DentalFlow/issues/387).

## P0 — Production recovery and migrations

| Hosted migration ledger (21 Dec export) | Rows | Applied | Rolled-back | Pending repository migrations | Unfinished |
| --------------------------------------- | ---: | ------: | ----------: | ----------------------------: | ---------: |
| Staging                                 |   72 |      70 |           2 |                            10 |          0 |
| Production                              |   54 |      53 |           1 |                            27 |          0 |

On 14 December 2026 IST, the completed, active migration names matched the first 53 repository migrations in production and all 70 in staging. Production has a contiguous pending batch. Neither project had unfinished active entries.

**Schema comparison.** Read-only PostgreSQL 17 metadata matched all seven counts and SHA-256 digests from the [isolated migration replay](https://github.com/piuushhh-07/DentalFlow/actions/runs/49165794069) at the respective boundaries. The comparison excludes the Prisma ledger, grants, function bodies and private Storage.

| Public application schema | Tables with RLS | Columns | Enums | Constraints | Indexes | Policies | User triggers |
| ------------------------- | --------------: | ------: | ----: | ----------: | ------: | -------: | ------------: |
| Production at 53          |           68/68 |     857 |    53 |         337 |     404 |        3 |            12 |
| Staging at 70             |           76/76 |     909 |    58 |         361 |     444 |        3 |            14 |

**Billing privileges remain a launch blocker.** The separate [catalogue privilege check](../scripts/migration-api-grants.sql) found effective table privileges for all three API roles on each of the three production billing tables and zero other application tables. Staging returned zero for both groups. No privileged operation or customer record was tested. These grants alone do not establish access to any row. After an approved rollout that includes migration 55, [repeat both checks](./DISASTER_RECOVERY_RUNBOOK.md#compare-the-deployed-schema-with-the-migration-replay) and require zero remaining application table privileges for each API role.

The pending batch includes foreign-key indexes, billing grant revocation,
payout idempotency, private insurance Storage policies, checkout tracking,
trial claims and consent, billing notification tables, operator permissions
and audit, support tickets and notification receipts. Review lock duration,
constraint validation and dependency order before a separately approved
deployment. No production migration was run.

All completed production migration names appear in staging. The production batch includes the private insurance Storage authorization helper and the AutoPay, platform operator, support, and notification migrations. Of the 70 staging entries, 41 match the current Git files byte for byte and 28 match after accounting for LF and CRLF. Of the 53 production entries, two match byte for byte and 50 match after accounting for line endings. The 14 December read-only checksum review matched the remaining entry, `20261118170000_patient_lead_conversion`, to historical revision `68cc3e9` with LF on staging and CRLF on production. The [diagnostic](./DISASTER_RECOVERY_RUNBOOK.md#read-only-migration-ledger-comparison) verified the reviewed replacement too. There were zero unexplained changes, sequence gaps, unfinished entries or duplicate completions. The strict checker returns `blocked` for both ledgers. No checksum or migration was rewritten. Both catalogs contain the `PatientLeadStatus.CONVERTED` enum value. Record this baseline alongside schema and runtime checks before a separately approved migration. [Migration issue #329](https://github.com/piuushhh-07/DentalFlow/issues/329)

The [14 December isolated replay for #509](https://github.com/piuushhh-07/DentalFlow/actions/runs/49264089490) compared both reviewed versions of migration 46. All seven schema digests matched at 53 and 70. The populated upgrade preserved both synthetic clinics, restored the earlier archive to an empty database and reapplied the pending batch. [Master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/49264089571) passed. Neither hosted ledger changed.

The [13 December PostgreSQL drill](https://github.com/piuushhh-07/DentalFlow/actions/runs/49068607160) recovered both synthetic clinics on a fresh server after removing the original one. Source removal through verification took 3.473 seconds for a 367,056-byte archive. The drill excluded exactly one later write and rejected a damaged archive. The [PR #498 disposable integration run](https://github.com/piuushhh-07/DentalFlow/actions/runs/49069280520) passed all 48 tests with zero skipped. Recovery of the encrypted synthetic PDF and verification of access took 105 ms in local Supabase. Both measurements describe disposable test fixtures.

The [recovery inventory](./DISASTER_RECOVERY_RUNBOOK.md) confirms Free-tier production and a private insurance bucket with no object records. There is no verified independent production export, retained file copy or timed hosted recovery. Production recovery objectives remain unproven.

On 13 December 2026, Piyush Kolte approved the [recovery targets](./DISASTER_RECOVERY_RUNBOOK.md#2-approved-recovery-objectives-and-ownership) and became the initial recovery and escalation owner. The maximum data loss is one hour, the maximum outage is eight hours and both data sources require 30 days of recoverable history. The [populated upgrade drill](https://github.com/piuushhh-07/DentalFlow/actions/runs/49070209894) preserved both synthetic clinic histories through migrations 54–70, restored the migration 53 archive to an empty database and successfully reapplied the pending SQL.

The owner-reported staging drill does not establish a production off-site
destination, timed restore, Storage recovery, or approval for spending. Verify
actual backup freshness, separate Storage recovery and measured service
restoration before opening the migration gate.
See [recovery issue #324](https://github.com/piuushhh-07/DentalFlow/issues/324)
and [Storage migration issue #329](https://github.com/piuushhh-07/DentalFlow/issues/329).

## P0 — Monitoring and incident response

On 14 December both [liveness](https://dental-flow-brown.vercel.app/api/health/live) and [database readiness](https://dental-flow-brown.vercel.app/api/health) returned fresh HTTP 200 JSON. The owner acknowledged both GitHub and email delivery of [manual drill #1](https://github.com/piuushhh-07/DentalFlow/actions/runs/49261624351). The [drill record](./PRODUCTION_MONITORING_RUNBOOK.md#verified-drill-on-14-december-2026) covers one intentional failure with no production traffic.

The owner led a [paper rollback decision](./PRODUCTION_MONITORING_RUNBOOK.md#paper-exercise-on-14-december-2026). [Issue #326](https://github.com/piuushhh-07/DentalFlow/issues/326) remains open. Investigate the gap of over 13 hours in visible scheduled checks, verify escalation and dependency alerts, assign backup coverage and exercise recovery in isolation.

## P1 — Security and final acceptance

On 13 December 2026, read-only hosted catalog checks confirmed:

| Insurance Storage authorization                                                        | Staging | Production |
| -------------------------------------------------------------------------------------- | ------- | ---------- |
| Legacy public helper exists                                                            | No      | Yes        |
| Private stable SECURITY DEFINER helper with empty search path and restricted execution | Yes     | No         |
| Authenticated Storage policies using the private helper                                | 3       | 0          |
| Private bucket                                                                         | Yes     | Yes        |

Supabase Security Advisor still reports leaked-password protection disabled in
both projects. The production advisor also reports authenticated execution of
the legacy public SECURITY DEFINER helper. The staging advisor no longer
reports that helper. These catalog and advisor checks do not prove hosted
role-revocation behavior or authorize production migration. See
[issue #329](https://github.com/piuushhh-07/DentalFlow/issues/329) and
[issue #331](https://github.com/piuushhh-07/DentalFlow/issues/331).

Verify private insurance Storage authorization in production after approved
migration. Resolve leaked-password protection in
[issue #331](https://github.com/piuushhh-07/DentalFlow/issues/331), including
provider plan requirements and any owner-approved change. The hosted [staging E2E run](https://github.com/piuushhh-07/DentalFlow/actions/runs/48845797419) passed 16 checks with zero failures and one optional resource-mutation check skipped. It verified staff workspace access, platform-admin and patient-export denials, and anonymous portal access. Hosted mandate billing and full onboarding and access-revocation acceptance remain separate.

## Consolidated repository verification

- **Current checkout, 15 December 2026 (`bbe807a` plus the local test fix below).** Local `npm test` passed 545/545 tests with no skips after correcting a Windows CRLF-sensitive migration-readiness test. It used a localhost-only placeholder `DATABASE_URL`; no database connection or migration was run. `npm run typecheck`, `npm run db:validate`, and `npm run lint` passed; lint reported eight warnings and no errors. The changed test passes Prettier. `npm run build` completed successfully. Repository-wide `format:check` is not clean: it reports broad pre-existing formatting drift and an unrelated malformed, untracked demo HTML file under `Downloads`. GitHub validate, integration and restore checks for merged PR #516 passed; the integration job is not hosted commercial acceptance.
- Billing recovery, PR #494: [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/49022422856) and [disposable Supabase integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/49022422899) passed. All six synthetic plan lifecycle fixtures exercise failed renewal, fixed grace expiry, blocked overlapping checkout, and captured payment recovery. These are not actual Razorpay transactions.
- Production monitoring, PR #490: [production health monitor](https://github.com/piuushhh-07/DentalFlow/actions/runs/49018646345) passed with the fresh-response contract. The MFA-protected manual webhook backlog report in PR #491 is not automated alert delivery.

- Billing hardening, PR #381: [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47686292897), [staging receiver CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47686292899) and [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/47686292940) passed. These cover synthetic charge handling, recovery, cancellation and webhook consistency, not hosted Razorpay settlement.
- Database and security, PR #382: [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47688509482) and [disposable integration](https://github.com/piuushhh-07/DentalFlow/actions/runs/47688509562) passed. The latter verifies local migration checksums, 70 protected tables, and patient portal cancellation boundaries. Hosted checksums and production migration approval remain separate.
- Production reliability, PR #383: [master CI](https://github.com/piuushhh-07/DentalFlow/actions/runs/47689186713), [synthetic archive restore](https://github.com/piuushhh-07/DentalFlow/actions/runs/47689186709) and [production health monitor](https://github.com/piuushhh-07/DentalFlow/actions/runs/47689186753) passed. These do not establish actual backup freshness, object recovery or acknowledged incident alerts.

## Final acceptance sequence

1. Obtain a current, reviewed staging deployment and independently confirm its Supabase target and Test Mode payment credentials.
2. Run the guarded staging Playwright workflow against the dedicated synthetic clinic. Record passed, failed and skipped tests separately. The ordinary CI routing smoke is not a substitute for browser workflow testing.
3. Complete the mandate-first billing walkthrough, including cancellation before the first fee. Separately verify a scheduled first charge and renewal with their processed webhooks, and record termination evidence.
4. Confirm the recovery budget and isolated target. Verify backup freshness, private object recovery and measured results against the approved objectives. Verify the production migration ledger and schema before obtaining explicit migration approval.
5. Verify scheduled alert routing, responder coverage, incident rehearsal and private Storage checks.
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
