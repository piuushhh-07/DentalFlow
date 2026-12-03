# DentalFlow Production SaaS Roadmap and Progress Tracker

**Repository:** `piuushhh-07/DentalFlow`  
**Tracking baseline:** `master` at the time this document is merged  
**Last evidence review:** 2026-12-03  
**Purpose:** Living engineering, launch-readiness, and long-term product roadmap. This tracker records repository and GitHub evidence; it is not a production certification.

## 1. Current progress snapshot

### GitHub PR task count

The actual PRs in the tracked range ` #140–#283` total **144 PR-sized changes**:

- **141 merged**
- **0 open**
- **3 closed without merge** (#152 — superseded by merged PR #216; #227 — superseded by merged current-master replacement #232; #229 — superseded by merged current-master replacement #232)

This count comes from both GitHub PR-list pages, not the numeric range length, not all product tasks, and not a percentage of production readiness. It includes PRs #269–#280, which were reopened from branch heads already merged by #254–#265; their merge commits are tree-identical to their first parents and introduced no additional source-tree changes. Counts checked against all 144 PR records on 2026-11-29.

### Latest verified changes

- **PR #341 — cross-clinic insurance Storage delete denial:** merged at `db22c7fbf3ed9d4a98a539b3b9d94d6145b6b7b2`; post-merge master CI [47109552011](https://github.com/piuushhh-07/DentalFlow/actions/runs/47109552011) passed. Adds a synthetic integration assertion that another clinic cannot delete a private insurance document and that the owner can still download it. The gated hosted integration execution remains separate and was not performed.

- **PR #338 — production health-monitor contract tests:** merged at `fb2168de05b88a15c9ae0fd81cc85dac7523319c`; PR CI [47081190902](https://github.com/piuushhh-07/DentalFlow/actions/runs/47081190902) and dependency audit [47081191006](https://github.com/piuushhh-07/DentalFlow/actions/runs/47081191006) passed. The shared monitor now has unit coverage for liveness/readiness contracts, HTTP failures, incomplete payloads, redirects, request timeouts, and missing configuration. Post-merge master CI was still running at evidence refresh; scheduled execution and alert delivery remain separately unverified.
- **PR #339 — backup and monitoring evidence refresh:** merged at `6e8207623599f802b0c07a35c5956e7e6837deaf`; PR CI [47083766294](https://github.com/piuushhh-07/DentalFlow/actions/runs/47083766294) passed. Post-merge master CI [47084014686](https://github.com/piuushhh-07/DentalFlow/actions/runs/47084014686) was still running at the time of this documentation update; do not treat it as passed until its build completes.
- **PR #337 — backup-plan and recovery evidence refresh:** merged at `876fcaf2705fe32c948bbcacb562759aed3121f9`; PR CI [47079653734](https://github.com/piuushhh-07/DentalFlow/actions/runs/47079653734) and post-merge master CI [47080130555](https://github.com/piuushhh-07/DentalFlow/actions/runs/47080130555) passed. Supabase organization evidence showed the production project on Free; automated daily DB backups are a paid-plan feature, database backups do not include Storage object bytes, and actual backup freshness/PITR/Storage recovery remain unverified. RPO, RTO, retention, recovery owner, and disposable restore budget remain undecided.
- **PR #336 — Supabase Auth hardening evidence refresh:** merged at `63e15a849a8ac9d589792b40cdc298ac2b9782e1`; CI [47078994767](https://github.com/piuushhh-07/DentalFlow/actions/runs/47078994767) passed. Read-only evidence records leaked-password protection disabled in production and staging; changing the provider-side setting remains owner-approved work.
- **PR #332 — paid-only integration fixture and insurance Storage authorization denial coverage:** merged at `86db589c4b9869d150d48f5f295112a2280020b0`. Guarded disposable Supabase integration run [47066204631](https://github.com/piuushhh-07/DentalFlow/actions/runs/47066204631) and post-merge master CI [47067277865](https://github.com/piuushhh-07/DentalFlow/actions/runs/47067277865) passed. The integration fixture explicitly replaces the clinic's current synthetic subscription to respect the one-current-subscription constraint. These tests do not establish hosted production Storage migration completion.
- **PR #333 — bounded PostgreSQL readiness probe:** merged at `ae642961d4849d769b204a0328cacf599a5b45e0`. CI [47067377509](https://github.com/piuushhh-07/DentalFlow/actions/runs/47067377509) and post-merge master CI [47076311177](https://github.com/piuushhh-07/DentalFlow/actions/runs/47076311177) passed. PostgreSQL acquisition, transaction execution, and public response have explicit time bounds.
- **PR #334 — production monitoring evidence refresh:** merged at `e4b1390418f8cae6fbb28288d6289e410575fa3e`; documentation-only. PR CI [47077157446](https://github.com/piuushhh-07/DentalFlow/actions/runs/47077157446) passed. The monitoring workflow is configured for a 15-minute schedule, but repository run history at the evidence check showed only one successful manual run and no scheduled execution. Alert delivery, responder acknowledgement, dependency-specific signals, and tabletop rehearsal remain unverified.
- **Current P0/P1 operational issues:** #324 backup/restore, #326 monitoring/incident response, #329 private Storage authorization migration, and #331 leaked-password protection remain open. Their cloud-side acceptance criteria require owner approval and/or provider-side verification; repository CI alone does not close them.

- **PR #213 — Supabase Data API grant audit:** merged; GitHub Actions passed. It covers 28 clinic-data tables and asserts RLS enabled plus no table-level SELECT/INSERT/UPDATE/DELETE privileges for `anon`, `authenticated`, and `service_role`. This is completed test coverage only—not complete tenant-isolation verification.
- **PR #214 — production SaaS roadmap:** merged; GitHub Actions run `46164224050` passed, including build.
- **PR #215 — initial tenant access surface catalog:** merged; GitHub Actions run `46164478750` passed, including build. It catalogued 23 `actions.ts` modules and 91 exports, but did not include seven other files declaring `"use server"`.
- **PR #216 — Razorpay streaming body limit:** merged; GitHub Actions run `46165227568` passed all validation stages, including build. PR #152 was closed without merge as superseded.
- **PR #217 — progress tracker refresh:** merged; GitHub Actions passed.
- **PR #218 — raw SQL inventory:** merged; GitHub Actions run `46166708884` passed. It catalogs 15 production source files with Prisma `$queryRaw` / `$executeRaw` and records a preliminary predicate review. It is not an exhaustive query-by-query authorization audit.
- **PR #219 — read-only staging security snapshot:** merged; GitHub Actions run `46166080416` passed. Staging showed 69/69 public tables with RLS enabled, but three billing tables still had effective Data API grants.
- **PR #220 — advisory-lock result compatibility:** merged; GitHub Actions run `46168126767` passed unit tests, typecheck, lint, Prisma validation, formatting, and build.
- **PR #221 — read-only production security snapshot:** merged; GitHub Actions run `46166274976` passed. Production showed 69/69 public tables with RLS enabled, but `billing_plan_versions`, `billing_payments`, and `clinic_subscriptions` still had effective table privileges for `anon`, `authenticated`, and `service_role`.
- **PR #222 — public-booking tenant test:** merged; GitHub Actions run `46166903963` passed. The guarded two-clinic integration suite asserts Clinic A cannot use Clinic B's dentist/chair IDs, including mixed-clinic resources, and rejected requests create no Clinic A request row.
- **PR #223 — roadmap evidence refresh:** merged; GitHub Actions passed.
- **PR #224 — insurance Storage authorization RPC tests:** merged; GitHub Actions run `46168568148` passed all stages, including build. It adds direct RPC assertions for owning-clinic access, cross-clinic denial, anonymous denial, malformed/unknown paths, and revoked membership. This is test coverage; hosted execution is still unverified.
- **PR #225 — guarded disposable Supabase workflow:** merged; GitHub Actions run `46167808585` passed. A manual, master-only workflow requires explicit confirmation and blocks the known production and staging project refs. Dedicated environment secrets and two synthetic Auth users are required.
- **PR #226 — progress and tenant audit evidence refresh:** merged; GitHub Actions run `46168988351` passed all stages, including build.
- **PR #227 — initial Server Action inventory test:** closed without merge. Its first CI attempt failed TypeScript iteration compatibility and subsequent formatting; it was superseded because its branch diverged from current master.
- **PR #228 — follow-up read-only billing grant verification:** merged; GitHub Actions run `46169760199` passed all stages, including build. Fresh read-only checks confirmed SELECT/INSERT/UPDATE/DELETE/TRUNCATE remain effective for all three Data API roles on the three billing tables in both staging and production. Both Prisma migration ledgers still lack `20261125203000_revoke_billing_data_api_grants`. No identifiable DentalFlow Prisma/Vercel connection appeared in the instantaneous `pg_stat_activity` snapshots; the runtime role remains unverified. A full sweep of every ordinary public table found only these three billing tables with any effective SELECT/INSERT/UPDATE/DELETE/TRUNCATE privilege for the three API roles. Supabase Security Advisor also reports 66 INFO RLS-enabled/no-policy findings, one authenticated-executable SECURITY DEFINER Storage RPC warning, and a staging-only leaked-password-protection warning; see the appended audit section for exact privilege and function checks.
- **PR #229 — complete Server Action inventory regression test:** closed without merge. Its branch became stale while the inventory test was being corrected and was replaced from current master by PR #232.
- **PR #230 — progress tracker refresh:** merged. It established this roadmap as the living progress tracker; current counts and later PRs are refreshed in this revision.
- **PR #231 — tenant page/loader access inventory:** merged. It catalogs 29 clinic-scoped page/export handlers plus the health and Auth callback routes, including observed guard markers and direct Prisma model references. This is static discovery evidence only; indirect repository calls and per-query authorization remain to be reviewed.
- **PR #232 — complete Server Action inventory regression test:** merged after GitHub Actions CI run `46172709645` passed on exact head `1b050cbdabb65a65e253b40cbd163906a85c2d96`; merge commit `53374dde9e05e972284a6587d162d25e6f2d26db`. It adds an automatic scan for all `"use server"` TypeScript modules and expands the catalog to **30 modules / 105 exports**, including seven previously omitted modules. This is a static inventory/guard-presence regression, not proof that all action queries are clinic-scoped.
- **PR #233 — exact pending Prisma migration state:** merged; GitHub Actions run `46172210703` passed. The read-only ledger comparison records 55 migration directories, 53 successful migrations in each of staging and production, no database-only migration names, and exactly two pending migrations in both environments: `20261125100000_index_uncovered_foreign_keys` and `20261125203000_revoke_billing_data_api_grants`. It also records the 18 missing index targets, historical rolled-back attempts, and that the deployed Prisma runtime role remains unverified. No migration was applied.
- **PR #234 — progress tracker refresh:** merged; GitHub Actions run `46173069925` passed. It corrected the tracked PR totals through #232 and recorded the merged Server Action and page/loader inventories.
- **PR #235 — guarded staging Playwright E2E workflow:** merged; GitHub Actions run `46174129351` passed on exact head `af36c7852368a2017aa20f093d477a4be88f3097`; merge commit `481d688c9fce9e6d166d1a2fa9050100096826f6`. It adds a manual-only staging workflow, exact host and clinic-ID guards, and an opt-in resource-mutation suite. This is an execution path, **not evidence that hosted E2E has run or passed**. The `e2e-staging` environment and synthetic clinic credentials/data must be configured before a manual run.
- **PR #236 — progress tracker refresh:** merged; GitHub Actions run `46174513489` passed; merge commit `5e495d1433fb96b5ca5fa9548c43d6d77b388b2e`.
- **PR #237 — Razorpay webhook signature edge cases:** merged; GitHub Actions run `46175346552` passed; merge commit `e8658fa82cc069735c188016ac1c4059828c55fa`. Adds raw-byte signature verification and rejection tests for wrong secrets and malformed encodings; no provider calls.
- **PR #238 — dependency security audit:** merged; GitHub Actions run `46175635151` passed; merge commit `31f7f2b527bc54a19ca7943a6a65f9939d65eb3d`.
- **PR #239 — dependency audit triggers:** merged; GitHub Actions run `46175920544` passed; merge commit `1ca3993cee30a90abd8f8e3fd926b331a9454fa7`. The audit now runs weekly, manually, and when dependency manifests/lockfiles change.
- **PR #240 — production dependency security blockers:** merged; GitHub Actions run `46176575951` passed on exact head `820e70338e6dc53cc37ea2f3ce34c22003baac56`; merge commit `9794faf4c807291a88cd0647321acfeadf2ab125`. Records the 16-finding dependency audit (including 1 critical overall and 1 critical production finding), identifies unsupported Next.js 14 / Prisma 6 release lines, and promotes the coordinated Next.js/React and Prisma 7 upgrades to P0. This PR changed documentation only; no package versions or lockfiles were modified.
- **PR #241 — progress tracker refresh:** merged; GitHub Actions run `46231454956` passed on exact head `a1a05c3c4bbecc7fc82e3a932d7df069af727420`; merge commit `5b3950a1e0c34057d09f23bf074331bb8ae57e7a`. This revision corrected the earlier count after checking both GitHub PR-list pages.
- **PR #242 — cross-clinic finance and inventory relational-integrity tests:** merged; GitHub Actions run `46232300144` passed on exact head `119de971afcb17a81acb973e66aece42cbd534a3`; merge commit `e550f226b429010548686ef957b8a38168eb9ef6`. Adds gated two-clinic disposable-database assertions that mismatched clinic IDs are rejected by composite foreign keys for dentist payouts/payments, vendor bill payments, inventory suppliers/orders/order lines, batches, and stock transactions. These are added test cases; the hosted disposable Supabase suite has not yet been run, so do not count them as executed tenant-isolation evidence.
- **PR #243 — roadmap evidence refresh:** merged; GitHub Actions run `46232563777` passed; merge commit `ec04f23d8de3397ce8993c31c5c1fe994c85495f`. Updated counts and recorded #241/#242 evidence, hosted-integration limitations, and staged dependency-upgrade prerequisites.
- **PRs #244–#248 — tenant authorization review and hardening:** merged. #244 synchronized the tenant-isolation inventory; #245–#246 recorded patient/appointment action reviews; #247 denies inactive clinic memberships; #248 rechecks active membership in team mutations.
- **PRs #249–#250 — finance idempotency:** merged. They prevent duplicate dentist-payout payments and make vendor-bill payment retries idempotent.
- **PR #251 — async Supabase cookies:** merged; both shared Supabase server-client factories now await `cookies()` before accessing the cookie store.
- **PRs #252–#265 — initial Next.js async request-prop migration:** merged. These batches migrated login/portal, clinic dashboard and directory, billing/insurance/reports, branches, recalls, appointments, inventory/operations, public booking, HR, team settings, finance, and related pages to Promise-based `params` / `searchParams`.
- **PRs #266–#268 — detail-page and patient-route migration:** merged. Added async props for recall and insurance detail pages, recall edit and export routes, patient detail/edit/treatment/estimate pages, and patient export.
- **PRs #269–#280 — duplicate no-op merges:** these reused branch heads already merged by #254–#265. Their merge commits did not change the repository tree; they are counted as GitHub PR records but not as additional implementation work. Do not reuse those old branch heads.
- **PR #281 — remaining async clinic and nested patient routes:** merged; GitHub Actions run `46280572875` passed on exact head `b6b59ea6f7e4fb62d07e979ca9cfcb6ca7bf8e64`; merge commit `5e963c1394b271648843b0000dcdca4cede33ab7`. It migrated the final identified clinic/finance/HR/inventory/insurance/branch-export and nested patient route props. Unit tests, typecheck, lint, Prisma validation, changed-file formatting, and build all passed.
- **PR #282 — production roadmap refresh:** merged; GitHub Actions run `46280995843` passed on exact head `fd68ccd25ecf81eaa69e9bec8d04b5a03909a53f`. Reconciles PR counts through #282, records the completed async-request migration, documents the no-op duplicate merges #269–#280, and sets the next framework target to Next.js 16 / React 19.2.
- **PR #283 — Next.js 16 / React 19 migration:** merged; GitHub Actions run `46281591071` passed on exact head `172793636127db28d292cb8d7694f8f091976acd` (unit tests, typecheck, ESLint, Prisma validation, formatting, production build). Upgraded Next.js to 16.4.6 and React/React DOM to 19.2.0; moved ESLint to v9 flat config and renamed `middleware.ts` to `proxy.ts`. Vercel preview remains quota-limited; no deployment was performed.
- **PR #284 — Next.js 16 / Prisma 7 migration notes:** merged; documentation only.
- **PR #285 — Prisma 7 PostgreSQL driver adapter:** merged; the application now uses Prisma 7.10.1 with the PostgreSQL driver adapter and explicit connection setup. This closes the Prisma 7 migration prerequisite previously listed in P0.6; it does not replace the need for fresh dependency auditing and runtime connection verification.
- **PR #286 — production migration workflow guards:** merged; the manual production migration workflow is restricted to master, validates the production project reference and requires explicit confirmation plus the `production` environment secret.
- **PRs #287–#288 — dependency security patches:** merged; targeted patches for the Effect ReDoS and PostCSS selector-parser advisories. Re-run the dependency audit before claiming the full advisory set is cleared.
- **PR #289 — patient lead migration retry safety:** merged; makes the lead enum migration safe to retry.
- **PR #290 — verified Supabase TLS trust:** merged; Prisma Postgres TLS now trusts the configured Supabase root CA while retaining `rejectUnauthorized: true`. The sensitive `SUPABASE_CA_CERT` value is configured in Vercel Production. Do not replace this with disabled certificate verification.
- **PR #291 — billing Data API tests:** merged; aligns integration expectations with server-only Prisma access to billing tables. The production billing-grant migration remains pending until the actual application database role is independently verified.
- **PR #293 — Razorpay webhook payment validation:** merged; validates provider payment status, amount, currency, and required payment entity before persisting a successful charge. The production deployment at `dpl_AYMFSoKTHVdMRwVKCaZSa3hj9Fxr` is READY on commit `e39c6e4`; its source tree includes the merged #290 and #293 changes.
- **PR #294 — finance payment idempotency across refreshes:** merged; closes issue #292. Dentist payout and vendor bill payment keys now persist in browser storage per clinic and target record, rotate only after a known result, and retain server-side payload comparison, advisory locks, and clinic-scoped uniqueness. Final push and PR CI passed on head `c3ae3362e88d38c16dc7fa3afb28ebd02fbd2577`; master CI run `46361323772` passed on merge commit `35d62d99969d5cb78d169f70cd748af8f08b3816`.
- **Production deployment status after PR #294:** no Vercel production deployment was found for merge commit `35d62d99969d5cb78d169f70cd748af8f08b3816` at the 2026-11-30 check. The latest READY production deployment remains commit `e39c6e4`; therefore the #294 finance key persistence change is merged but not yet confirmed live.
- **Owner sign-in recovery:** the deployed runtime has logged successful `auth.supabase.get_user` operations after the TLS fix, but no complete owner sign-in/profile persistence/onboarding was verified. The known confirmed Auth user still needs to complete the normal sign-in and clinic onboarding flow; do not manually insert profile or membership rows.
- **Production billing configuration:** Razorpay credentials and live plan IDs were found configured for Preview, not Production. Live checkout/webhooks are not ready; no live credentials or plan IDs were created or copied.

- **Next.js 16 migration:** completed in PR #283 after the async App Router request API preparation in PRs #251–#281. The codebase now uses Next.js 16.4.6 / React 19.2.0, ESLint 9 flat config, and the `proxy.ts` convention. This is a source/CI verification result; staging E2E and production deployment are still outstanding.
- **Dependency audit run #46176207735:** completed successfully on master commit `1ca3993cee30a90abd8f8e3fd926b331a9454fa7`. Full dependency tree: **16 findings** (1 critical, 8 high, 7 moderate). Production-only tree: **6 findings** (1 critical, 5 high). See [the run and 30-day JSON artifact](https://github.com/piuushhh-07/DentalFlow/actions/runs/46176207735). This changes the dependency security baseline to a **P0 launch blocker**; see P0.6 below.
- **PR #152 — Razorpay streaming body limit:** closed without merge because its long-lived branch became stale and CI did not pass. The same fix was recreated from current master in PR #216, which is merged (head `6d0ff442a377fc131346ffd66652548306ffe137`, merge `5f66a1e13ac024d6441fd21ae52e3ce84849e7b3`). The replacement, not #152, is the completed work item.
- **Vercel preview builds:** remain rate-limited by the current build quota. This is separate from GitHub Actions and is not treated as source-code failure.

### Current production security blocker — **P0 / NOT APPROVED TO CHANGE**

The production snapshot in `docs/PRODUCTION_SECURITY_AUDIT_2026-11-28.md` records the three billing-table grant drift described above. RLS is enabled, and the inspected browser-facing policies are SELECT-only, so this is not evidence that a cross-clinic exploit succeeded. However, the intended no-Data-API-grants condition is not met.

The matching migration exists in master and is also pending in staging. It revokes all privileges on those three tables from `anon`, `authenticated`, and `service_role`. Do not apply it to staging or production without explicit approval and a reviewed runtime-access plan. The app's deployed Prisma role/connection path has not yet been proven from the production SQL inspection session.

### Current execution blocker — disposable integration target

The connected Supabase project inventory was checked on 2026-11-29. The dedicated `dataflow-integration-test` project (`pblfnciayttdfpzkjutj`) is `INACTIVE`. Staging and production are active and explicitly excluded as test targets.

The guarded workflow `.github/workflows/disposable-supabase-integration.yml` is manual-only and master-only. It requires `confirm_disposable_target=yes` and ten `disposable-integration` environment secrets. It runs diagnose → prepare → two-clinic tests. The current GitHub integration has no workflow-dispatch action, so no run was started.

Do not restore the paused project or substitute staging/production without explicit authorization. Hosted two-clinic verification remains **BLOCKED**, not passed.

### What these counts do not mean

PR completion, static review, RLS enabled, and a green unit-test CI run do not certify tenant isolation, backup recovery, Storage-object isolation, privacy compliance, or production readiness. The guarded disposable-Supabase suite, production-equivalent runtime-role checks, E2E, restore drills, and independent review remain separate evidence requirements.

## 2. Readiness rules

Use these labels consistently:

- **Verified in CI:** the named GitHub Actions job passed on the exact commit SHA.
- **Implemented:** code or documentation exists in the repository; runtime/deployment behavior may still be unverified.
- **Partial:** some required paths or scenarios are covered, with known gaps.
- **Unverified:** no adequate evidence from the target environment or required test run.
- **Blocked:** progress depends on a missing external configuration, decision, quota, or approval.
- **Complete:** all stated acceptance evidence exists. Completion of a PR or unit test alone does not close a broader launch gate.

No static code review, RLS migration, grant assertion, health endpoint, or passing unit suite alone certifies tenant isolation, backup recovery, privacy compliance, or production readiness.

## 3. P0 — must close before real-clinic commercial launch

### Production read-only evidence — **P0 BLOCKER IDENTIFIED (2026-11-28)**

The read-only production snapshot is recorded in `docs/PRODUCTION_SECURITY_AUDIT_2026-11-28.md`. Production has 69/69 public tables with RLS enabled, but the three billing tables `billing_plan_versions`, `billing_payments`, and `clinic_subscriptions` still have effective table privileges for `anon`, `authenticated`, and `service_role`. Master migration `20261125203000_revoke_billing_data_api_grants` is not applied in production; the latest applied Prisma migration is `20261121150000_revoke_remaining_clinic_api_grants`.

This is a production configuration gap relative to current master. It is not proof of a successful cross-clinic exploit, because RLS still applies to browser roles and the current billing policies are SELECT-only. However, it means the no-grants exit condition is not met. Do not apply the pending production migration without explicit approval. The Supabase SQL inspection session was `postgres`; the deployed Prisma runtime role remains unverified.

### P0.1 Tenant isolation proof — **PARTIAL / NOT CLOSED**

Existing evidence includes server-side membership/role guards, clinic-scoped repositories, composite relationships, selected two-clinic integration assertions, raw SQL audit work, insurance Storage checks, and the #213 Data API grant test across 28 tables. PR #232 has merged a static regression inventory for 30 Server Action modules / 105 exports; PR #231 has merged the complementary static page/loader inventory for 29 clinic-scoped handlers. PR #242 adds gated composite-FK rejection tests for cross-clinic finance and inventory linked records. Neither inventory nor the new FK tests proves every action/loader query is scoped or that the hosted disposable suite has passed.

Remaining work:

1. Complete the per-export authorization and data-flow review for all 105 Server Action functions across 30 modules (the expanded catalog and automatic module scan merged in PR #232). The 29 clinic page/export handlers have a preliminary static inventory in PR #231, but each loader still needs its trusted clinic source, guard, role, and linked-record query traced. Continue the inventory through feature repositories, API routes, browser table/RPC operations, Storage, cron jobs, payment webhooks, and membership lifecycle paths.
2. For each tenant-owned operation, document the trusted clinic-identity source, authorization guard, role, data operation, and positive/negative two-clinic test.
3. Inspect actual target-project RLS policies, table grants, runtime database role attributes, connection/pooler behavior, and Storage bucket/policy configuration.
4. Configure the `disposable-integration` GitHub environment secrets listed in PR #225, then manually run the guarded disposable Supabase workflow with two independent synthetic clinic users and production-equivalent runtime role/connection behavior. The workflow is implemented but has not yet been run.
5. Include cross-clinic reads, inserts, updates, deletes, mismatched linked IDs, revoked/downgraded membership, raw SQL, REST/Data API, and private Storage object access.
6. Have an independent reviewer inspect the completed inventory and evidence.

**Exit evidence:** exhaustive inventory; green hosted disposable integration run; recorded effective grants/policies/role attributes; direct Storage RPC and object-policy verification; independent review. PR #213 and PR #224 add test coverage, but neither proves the hosted suite passed.

### P0.2 Database and migration safety — **PARTIAL / TARGET STATE UNVERIFIED**

- Reconcile checked-in Prisma migrations against the intended non-production project and migration ledger. The earlier PR #233 snapshot found 55 migration directories and 53 successful migrations in each environment. The current 2026-11-30 read-only review finds **three migrations pending in production**: `20261125100000_index_uncovered_foreign_keys`, `20261125203000_revoke_billing_data_api_grants`, and `20261129100000_dentist_payout_payment_idempotency`. Staging has these three migrations applied, but its ledger also records three interrupted patient archive/lead-conversion migrations; reconcile that history separately.
- Review the billing grant migration against the deployed Prisma runtime role and server-only billing access design. It remains pending in production; staging has applied it. The deployed role is still unverified. The index migration targets are currently tiny, but ordinary index creation still takes DDL locks. Historical rolled-back attempts were each followed by a successful attempt; there are no database-only migration names.
- Validate clean-database migration and representative staging restore/migration behavior on disposable targets.
- Confirm indexes, constraints, RLS/policies, grants, and Storage bucket idempotency.
- Verify runtime transaction-pooler and direct migration connection configuration separately.
- Document migration lock, timeout, rollback/forward-fix, and recovery procedures.

**Exit evidence:** disposable clean install and upgrade tests pass; staging migration rehearsal passes; target identity and migration ledger are reviewed. Production migrations remain disabled unless explicitly approved.

### P0.3 Privacy, data lifecycle, and legal readiness — **PARTIAL**

- Complete data-flow and vendor inventory for patient, clinical, financial, insurance, authentication, analytics, logs, backups, and AI processing.
- Define patient export completeness, retention, correction, erasure, legal holds, audit-history exceptions, and Storage lifecycle.
- Define clinic/controller and vendor/processor responsibilities, consent language, access requests, breach escalation, and incident notification with qualified legal/privacy review.
- Verify patient export includes/excludes exactly the documented data and does not expose internal object paths or secrets.
- Review AI document processing before sending any real patient or insurance documents to an external provider.

**Exit evidence:** approved policy and vendor records; synthetic export/retention/erasure tests; incident and request-handling procedures. No legal-compliance claim from code alone.

### P0.4 Backup, restore, and disaster recovery — **UNVERIFIED / FREE-PLAN BACKUP GAP EVIDENCED**

- A read-only Supabase organization check on 2026-12-03 reports the Airnoxae Technologies organization on the **Free** plan. Supabase's current [backup documentation](https://supabase.com/docs/guides/platform/backups) says automated daily backups are included on Pro, Team, and Enterprise, while Free projects should create regular off-site `supabase db dump` exports. Actual production export existence/freshness has not been verified.
- Supabase documents that database backups exclude Storage API object bytes. Private Storage metadata may be restored with the database, but deleted object bytes are not; a separate object backup/recovery path is required and remains unverified.
- PITR is a paid add-on on eligible paid plans and requires at least Small compute. No PITR setting, retention, or recovery window has been evidenced. Do not upgrade or enable add-ons without explicit cost approval.
- Define database and Storage RPO/RTO, retention, recovery owner, escalation, and incident communication with the business owner. All remain **TBD**.
- Use the documented no-cost local rehearsal (empty local PostgreSQL database, committed Prisma migrations, and repository synthetic-data tests) while the Free-plan hosted project limit prevents a separate disposable project. This verifies migration reproducibility and test contracts only; it is not a production backup restore and does not verify Storage object recovery.
- Run a restore drill only into an explicitly approved isolated project; the known integration project is inactive and must not be reactivated or reused without separate approval.
- Verify schema, relationships, RLS, Storage metadata **and object bytes**, and synthetic application access. Record actual restore duration and data-loss window.

**Exit evidence:** dated evidence of an available off-site database backup/export and separately recoverable private Storage objects; approved RPO/RTO and operational ownership; and a passing isolated restore drill. Never run restore tests against production or staging.

### P0.5 Production operations and release controls — **PARTIAL / DEPLOYMENT EVIDENCE REQUIRED**

- Configure external uptime/error monitoring and alert routing for app, Auth, database, connection saturation, Storage, scheduled jobs, and provider failures.
- Establish support intake, on-call ownership, severity levels, escalation, and incident timeline procedure.
- Verify environment separation, secret scopes, Auth URLs/redirect allowlists, domain/SSL, and least-privilege access.
- Ensure CI covers tests, typecheck, lint, Prisma validation, formatting, and build. PR #225 adds a guarded manual disposable integration workflow; configure its dedicated environment secrets and separately add/run E2E with protected test-only credentials.
- Rehearse deploy, rollback, forward-fix, and incident response.
- Verify production health and synthetic smoke tests after an explicitly approved deployment.

**Exit evidence:** alerts demonstrated with synthetic failures; runbooks rehearsed; release gate evidence recorded. A passing `/api/health` checks only the database probe and is not full dependency health.

### P0.6 Supported dependency and security baseline — **PARTIAL / CURRENT AUDIT REQUIRED**

The first package-level npm audit completed on 2026-11-28 (master run `46176207735`):

- All dependencies: **16 findings** — 1 critical, 8 high, 7 moderate.
- Production dependencies only: **6 findings** — 1 critical, 5 high.
- Direct production packages: `next@14.2.35` (critical) and `prisma@6.19.2` (high).
- Production transitive findings include `@prisma/config` via `deepmerge-ts` and `effect`, plus `postcss`.
- Development-only findings include ESLint/TypeScript ESLint packages, `glob`, `minimatch`, and `postcss-selector-parser`.

This is an npm advisory inventory, not proof that every listed vulnerability is exploitable in this deployment. However, both direct dependencies are on unsupported release lines: Next.js 14 is listed as unsupported, and Prisma ORM 6 security support ended on 19 November 2026. Next.js lists 15.5.29 (Maintenance LTS through 31 January 2027) and 16.4.5+ (Active LTS) as patched release lines. The npm audit fix metadata recommends `next@16.4.6` and `prisma@7.10.1`. See [Next.js support policy](https://nextjs.org/support-policy), [Next.js November 2026 security release](https://nextjs.org/blog/november-2026-security-release), and [Prisma ORM release status](https://www.prisma.io/docs/orm/release-status).

The Next.js 16 / React 19.2 upgrade is complete in PR #283, and the Prisma ORM 7 PostgreSQL driver-adapter migration is complete in PR #285. Targeted dependency security patches are merged in PRs #287–#288. The old 2026-11-28 audit is a historical snapshot only; run a fresh full and production-only dependency audit on current master before claiming the advisory set is cleared. Keep Prisma 8 RC out of production scope. The app uses Supabase Postgres through the Supavisor pooler; verify Prisma 7 adapter pooling and the verified root-CA TLS configuration against the deployed runtime. See the [Prisma v7 upgrade guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7).

**Required work:**

1. Run current full-tree and production-only dependency audits on master; triage each remaining advisory and patch only affected packages. Do not run blanket `npm audit fix --force`.
2. Verify Prisma 7 driver-adapter connection pooling, TLS root-CA trust, and the actual production database role using read-only checks and approved smoke tests.
3. Re-run unit tests, typecheck, lint, Prisma validation, formatting, build, disposable Supabase integration, and dedicated staging E2E after any dependency/security change.
4. Record the current audit output and any accepted residual findings with explicit owner and remediation date.
5. Keep production deployment and production database migrations subject to explicit approval; do not weaken TLS verification or apply billing grants changes before the runtime role is proven.

No dependency versions or lockfiles have been changed by the audit workflow.

## 4. P1 — complete before broad paid rollout, or document an approved deferral

### P1.1 End-to-end workflow assurance — **PARTIAL**

PR #222 adds a guarded two-clinic integration assertion for public-booking resource IDs, and PR #224 adds direct insurance Storage RPC assertions. Ordinary CI verifies the test files compile and the application builds; it does not execute the gated hosted Supabase integration suite. The new PR #225 workflow makes that run possible after disposable environment secrets are configured. PR #235 adds a manual-only, host-allow-listed Playwright workflow in `e2e-staging`. Owner/staff and patient-export tests are pinned to a configured synthetic clinic ID; resource mutation tests remain disabled unless explicitly selected. The workflow has not yet been run because the dedicated GitHub environment and synthetic account secrets are not confirmed configured. Build and run browser E2E coverage for the critical clinic journeys:

- Signup/sign-in, onboarding, clinic selection, owner/staff permissions, invitations/revocation.
- Patient registration/update, consent, archive/export/retention lifecycle.
- Appointments, dentist/chair assignment, conflict and duplicate submission handling.
- Treatment plans/visits, FDI odontogram, clinical records, prescriptions.
- Estimates, payments, refunds, insurance claims/documents/payments.
- Recall queue, WhatsApp consent/manual confirmation, and subscription access.
- Cross-clinic URL/ID tampering, session expiry, revoked membership, and role downgrade.

Use synthetic data only. CI currently does not establish that browser E2E or hosted disposable-Supabase integration has passed unless a named run proves it.

### P1.2 Billing lifecycle and entitlements — **PARTIAL**

- Razorpay webhook streaming/body-limit fix is merged in PR #216; PR #152 remains closed without merge. PR #220 has fixed the remaining Prisma advisory-lock `void` query results and passed all GitHub Actions stages. Continue provider reconciliation, retry, duplicate-event, and sandbox lifecycle tests.
- Test sandbox checkout, signature validation, duplicate/replayed events, ambiguous provider outcomes, retries, refunds, cancellations, grace periods, delinquency, plan changes, and reconciliation.
- Verify tenant-bound server-side entitlements, owner access, staff restrictions, and feature/module limits.
- Add operator reconciliation and support workflows.

**Safety:** no live charges, refunds, payment-provider production configuration, or real customer billing without explicit approval.

### P1.3 Insurance Storage and document safety — **PARTIAL**

- Verify actual private bucket existence, allowed MIME types/size limits, RLS/storage policies, and path semantics in a disposable hosted project. PR #224 adds direct RPC authorization tests, but hosted execution is still pending.
- Test upload/download/sign/delete, wrong clinic/claim/document IDs, malformed paths, oversized or mismatched content, cleanup failures, and replacement recovery.
- Confirm failed database registration cannot leave uncontrolled orphan objects and failed cleanup is observable/retryable.
- Verify backup and restore coverage for private objects.
- Keep AI extraction and coverage recommendations disabled for real documents until provider privacy, retention, contractual terms, source verification, and human review are approved.

### P1.4 Communications reliability — **PARTIAL / LIVE DELIVERY DISABLED**

- Validate opt-in and withdrawal at execution time, templates, idempotency, provider timeouts, retries, duplicate suppression, and delivery-state semantics.
- Add safe operational visibility for failed/ambiguous jobs and dead-letter/manual recovery.
- Confirm cron authentication and scheduling without sending real messages.
- Document provider acceptance vs actual delivery/read confirmation.

**Safety:** no real WhatsApp sends, scheduled live delivery, or production credentials without explicit approval.

### P1.5 Monitoring, support, and operational controls — **PARTIAL**

- Add actionable alert routing and dashboards with privacy-safe telemetry.
- Define support access controls, audit trails, escalation and response targets. PR #340 adds a proposed privacy-safe support-intake record, triage workflow, and paper tabletop procedure; responders, support hours, alert receipt, and actual rehearsal remain unassigned or unverified.
- Monitor background-job lag/failures, webhook processing, payment reconciliation, database pool saturation, Storage usage, backup status, and restore outcomes.
- Add operational dashboards and documented manual recovery for stuck jobs.

### P1.6 Subscription and clinic onboarding operations — **PARTIAL**

- Verify trial/plan activation, plan changes, cancellation, renewal, grace, delinquency, access restrictions, and reactivation.
- Build clinic onboarding checklist, owner setup, staff access, import/export support, and support escalation.
- Ensure no user-supplied clinic or role identifier bypasses trusted membership checks.

### P1.7 Authentication and Supabase security configuration — **PARTIAL**

- The 2026-12-03 Supabase Security Advisor read-only audit reports `auth_leaked_password_protection` in both production (`paelfcdieccydwvtcyeq`) and staging (`zlloccntplmjtmqpntiy`): compromised-password checks against HaveIBeenPwned.org are disabled. This supersedes the narrower 2026-11-28 snapshot, which recorded the warning only in staging.
- Supabase Auth configuration changes are provider-side operations, not application-code fixes. Confirm current plan eligibility and the current dashboard/API behavior before attempting the setting change; the available evidence indicates this capability requires a paid Supabase plan. Do not upgrade a project or organization, change billing, or alter Auth configuration without explicit owner approval.
- After approval, enable leaked-password protection in staging first and verify signup and password-change rejection behavior with synthetic accounts only. Confirm existing synthetic clinic access and recovery flows remain functional. Obtain separate explicit approval before any production Auth setting change.
- Verify the Auth password policy, email confirmation, redirect allowlists, session lifetime, MFA/admin access, and recovery flows in both environments. Never test with real clinic credentials or expose password values in logs.
- The authenticated-executable `SECURITY DEFINER` insurance Storage RPC is intentional in the current design: direct privilege checks show EXECUTE for `authenticated` only, not `anon` or `service_role`; PR #224 adds authorization assertions. Continue reviewing its function body and policies, and require the hosted disposable integration run before sign-off.
- Do not change Supabase Auth settings or function grants without reviewing impact and explicitly approving production configuration changes.

**Exit evidence:** plan eligibility and setting state evidenced for both projects; staging Auth hardening verified with synthetic accounts; production setting independently verified after separate approval; and the Storage RPC's intended privilege boundary exercised in the hosted disposable environment.

## 5. P2 — professional product maturity and scale

These are not launch blockers unless included in the commercial promise. Prioritize using customer evidence and measured demand.

- Multi-branch clinic groups, branch-level roles, consolidated reporting, and branch transfer safeguards.
- Inventory, procurement, supplier returns, expiry/FEFO, wastage, and stock reconciliation.
- Dental lab cases, turnaround tracking, and vendor coordination.
- Equipment maintenance and sterilisation/infection-control workflows.
- Staff attendance, shifts, leave, and payroll/export integrations.
- Patient portal, appointment requests, cancellation requests, care history, and printable summaries.
- Patient lead/CRM pipeline and conversion tracking.
- Advanced finance: cash management, receivables/payables, dentist payouts, reconciliation, and exports.
- Clinical workspace expansion, consent/signatures, imaging/document workflows, and audit-grade amendments.
- Accessibility, localization, mobile usability, and performance budgets.
- API/webhook ecosystem, scoped API keys, partner integrations, and developer documentation.

Do not duplicate existing domain models or ship modules merely because an old branch exists. Review each candidate against current master, schema, security, tests, and product demand before opening a PR.

## 6. Professional SaaS development roadmap — continues after launch

Launch readiness is a gate, not the end of product development. After the P0/P1 launch gates are satisfied, continue through these operating stages:

### Stage A — Stabilize the first paid cohort

- Onboard a small, explicitly approved clinic cohort.
- Track activation, time-to-first-value, weekly active clinics, appointment workflow completion, support tickets, and churn reasons.
- Review incidents and data access audit trails weekly.
- Release small, reversible improvements with feature flags where practical.

### Stage B — Reliability and performance engineering

- Establish service-level indicators (SLIs) for availability, latency, error rate, job completion, and provider outcomes.
- Define service-level objectives (SLOs), error budgets, and release freeze rules.
- Profile real query shapes using privacy-safe telemetry; optimize indexes and query plans from measured bottlenecks.
- Load-test representative multi-tenant workflows and concurrency with synthetic datasets.
- Exercise connection-pool saturation, provider outage, webhook replay, job backlog, and recovery scenarios.

### Stage C — Security and compliance operations

- Schedule recurring access reviews, dependency/security scans, penetration tests, and independent tenant-isolation reviews.
- Maintain threat models, data-flow maps, subprocessor inventory, retention schedules, and incident exercises.
- Add audit evidence and controls for privileged support access.
- Reassess legal/privacy requirements as customer geography and data processing change.

### Stage D — Scale architecture only when metrics justify it

- Measure database CPU, I/O, connection saturation, query latency, Storage throughput, queue lag, and tenant workload distribution.
- Introduce caching, queues, read replicas, partitioning, or service extraction only when a measured bottleneck and consistency model justify each change.
- Preserve tenant boundaries, idempotency, auditability, and data ownership across any new component.
- Test migrations and rollback paths at realistic data volumes before rollout.

### Stage E — Product expansion and ecosystem

- Prioritize roadmap modules from clinic interviews, usage analytics, support themes, and willingness-to-pay evidence.
- Add integrations through documented contracts, least-privilege credentials, retries, reconciliation, and observable failure handling.
- Build public API/webhook contracts and partner onboarding only after security and support controls are ready.
- Revisit pricing and packaging using observed value and operating costs.

### Stage F — Mature engineering organization

- Establish architecture decision records, coding standards, review ownership, release notes, and deprecation policy.
- Maintain a versioned API/schema compatibility strategy.
- Add staging data management, synthetic monitoring, disaster-recovery exercises, and recurring capacity reviews.
- Define ownership for security, privacy, reliability, customer support, and incident response as the team grows.

## 7. Explicit safety boundaries

Until the user explicitly approves the exact operation:

- Do not apply production database migrations or alter production RLS/grants/roles/policies.
- Do not charge, refund, or otherwise transact real money.
- Do not send real WhatsApp messages or enable live scheduled delivery.
- Do not change production environment variables, provider secrets, domains, or deployment settings.
- Do not run destructive production data operations, restores, or erasure jobs.
- Use synthetic data and verified disposable targets for integration and recovery testing.

A user approval for one operation does not imply approval for another.

## 8. Working protocol and status updates

1. Work in small, reviewable branches and pull requests against current `master`.
2. Inspect exact PR head SHA and GitHub Actions run before merge.
3. Merge only after required CI succeeds and the diff is reviewed. A failed or pending run is not merge approval.
4. Treat Vercel quota/rate-limit failures separately from source-code CI failures.
5. Never report a test as passed unless its exact run and result are available.
6. Keep hosted integration, E2E, production configuration, and operational evidence separate from unit-test status.
7. Update this document when evidence changes: PR merged, test run passed, hosted integration completed, deployment verified, or a launch gate formally accepted.
8. Keep progressing beyond launch gates into the professional SaaS roadmap; do not mark the project finished merely because a launch checklist is closed.

## 9. Source documents

- `docs/SAAS_IMPLEMENTATION_PLAN.md` — feature baseline, milestones, rollout/rollback principles, and explicit unknowns.
- `docs/TENANT_ISOLATION_AUDIT_INVENTORY.md` — tenant access surfaces, evidence, test procedure, and isolation exit criteria.
- `docs/TENANT_ACCESS_SURFACE_CATALOG.md` — 30 Server Action modules / 105 exports, with an automatic source scan enforced by CI after PR #232.
- `docs/E2E_STAGING_RUNBOOK.md` — dedicated staging environment secrets, host guard, manual Playwright run procedure, and optional resource-mutation controls.
- `docs/TENANT_RAW_SQL_INVENTORY.md` — 15 production raw-SQL source files and preliminary predicate review.
- `docs/TENANT_PAGE_LOADER_INVENTORY.md` — 29 clinic-scoped page/export handlers and two non-clinic route entries; static discovery only.
- `docs/STAGING_SECURITY_AUDIT_2026-11-28.md` and `docs/PRODUCTION_SECURITY_AUDIT_2026-11-28.md` — read-only environment snapshots and outstanding grant/Storage review items.
- `docs/OPERATIONS_RUNBOOK.md` — health endpoint semantics, operational triage, deployment checklist, and known operational gaps.
- `docs/OWNER_STAFF_PERMISSION_MATRIX.md` — role and membership access model.
- `README.md` — local setup, guarded disposable integration suite, WhatsApp semantics, insurance Storage, and privacy/backup caveats.

This roadmap should be revised from repository and environment evidence, not optimistic estimates.
