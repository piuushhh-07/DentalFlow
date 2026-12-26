# Hosted acceptance execution kit

This runbook operationalizes, but does not change, the 17 acceptance criteria
in [COMMERCIAL_LAUNCH_GATES.md](../COMMERCIAL_LAUNCH_GATES.md). It is a
preparation aid, not evidence that any hosted gate passed. The current launch
decision remains **NO-GO** until each gate has current, reviewed evidence.

## Controls for every run

- Use only the dedicated staging project, immutable reviewed Preview, and
  dedicated synthetic clinic/accounts. Independently confirm the Supabase
  project, deployment SHA, Razorpay Test Mode and clinic before entering
  credentials.
- Keep registration, live payments, migrations and production setting changes
  closed unless an accountable owner separately approves the specific action.
  Never use a production clinic or patient record as a test fixture.
- Do not paste credentials, raw provider payloads, patient information,
  checkout links, database URLs, cookies or access tokens into reports, issues
  or logs. Record run URLs, commit/deployment identities, timestamps, aggregate
  results and sanitized evidence only.
- Record **pass**, **fail**, **blocked** and **skipped** separately. A skipped
  required action, synthetic test, unit test or code merge cannot satisfy a
  hosted requirement.
- Before any write, confirm a recoverable synthetic state and the documented
  rollback/stop procedure. On mismatch, preserve the current state and stop;
  do not retry an event, checkout, migration or mutation until its exact state
  is understood.

## The 17 gate kits

### 1. Signed webhook delivery

- **Access and target:** Owner-approved Razorpay Test Mode operator, staging
  deployment operator and reviewer for the restricted
  `billing-staging-evidence` environment. Confirm the dedicated staging
  receiver and matching Test Mode secret privately.
- **Procedure:** Run the read-only **Staging webhook signing-secret check**
  workflow first. Then obtain an actual successful Test Mode delivery from
  Razorpay and run **Guarded Staging Signed Delivery Evidence** on `master`
  with that exact authorization event ID. If retry is approved, record the
  baseline fingerprint, request redelivery of the same event, and rerun with
  the baseline.
- **Pass/evidence:** Dashboard delivery result plus workflow links show a
  valid signature, one processed authorization for the synthetic mandate and
  the matching trial. The approved retry preserves the event/trial fingerprint.
- **Stop/rollback:** A matching secret diagnostic or a successful no-event
  probe is not actual delivery. On HTTP 400, inspect the receiver runbook and
  stop before replaying. No valid webhook should be manually submitted.

### 2. AutoPay lifecycle

- **Access and target:** Owner-approved Test Mode, a fresh confirmed synthetic
  owner, approved staging Preview and explicit approval before retaining a
  mandate for later scheduled charges.
- **Procedure:** Follow the
  [mandate-first staging walkthrough](../E2E_STAGING_RUNBOOK.md#hosted-razorpay-test-mode-walkthrough).
  Verify all six plan mappings, consent, authorization, trial dates,
  cancellation-before-fee and zero subscription-fee payments. For a separately
  approved retained synthetic mandate, run **Guarded Staging AutoPay Charge
  Evidence** after the scheduled first charge and again after renewal.
- **Pass/evidence:** Provider dashboard, processed signed events and local
  billing periods agree on mandate, payment, amount, INR currency and period;
  the initial trial lasts at least seven days and no charge is brought forward.
- **Stop/rollback:** If the Test Mode method cannot survive the schedule, keep
  first-charge/renewal open. Do not retain a mandate, accelerate time, use real
  payment details, repeat an expired reservation or create a second checkout
  to diagnose the first.

### 3. Failed-payment recovery

- **Access and target:** Owner-approved staging billing operator, Razorpay
  Test Mode read access and a dedicated synthetic clinic with a documented
  baseline.
- **Procedure:** Exercise failed renewal, notification, grace, read-only
  expiry and recovery using the existing staging flow. Compare each provider
  result to the clinic subscription, sanitized webhook ledger, payment row,
  receipt and entitlement state. Run `npm test` for local regression coverage;
  it does not create hosted provider evidence.
- **Pass/evidence:** Failed payment stays unpaid; access follows the reviewed
  grace/expiry policy; a later captured payment restores the expected access
  and period exactly once. Attach sanitized provider and app evidence.
- **Stop/rollback:** Do not create live charges or edit provider/application
  ledgers to force a match. If records disagree, preserve access and data,
  capture the mismatch, and have the owner/provider operator reconcile it
  before retry.

### 4. Disaster recovery

- **Access and target:** Owner approves a no-cost, encrypted off-site
  destination, separate key custody, retention and isolated recovery target.
  A recovery operator and independent verifier must be available.
- **Procedure:** Synthetic-only rehearsal:
  `bash scripts/rehearse-database-restore.sh` and
  `bash scripts/rehearse-populated-upgrade.sh`. For hosted evidence, follow
  [DISASTER_RECOVERY_RUNBOOK.md](../DISASTER_RECOVERY_RUNBOOK.md), recover
  database and private-file copies together into an isolated target, and run
  the reviewed recovery acceptance verifier against private input.
- **Pass/evidence:** Both histories cover 30 days, their common restore point
  is no more than one hour old (RPO), and verified service recovery is within
  eight hours (RTO). Preserve encrypted archive integrity, trusted independent
  digest, tenant-denial and authorized-file checks, timestamps and sanitized
  duration measurements.
- **Stop/rollback:** Synthetic CI is not hosted recovery. Do not export,
  transfer or overwrite production data, create a paid resource or change a
  backup plan without separate approval. Stop if file/database points differ,
  a digest fails or a clinic boundary fails.

### 5. Migration and private-file safety

- **Access and target:** Migration owner, database operator and independent
  reviewer. Require the exact target identity, fresh verified recovery,
  reviewed schema/checksum manifest and separate staging approval; production
  authorization is separate.
- **Procedure:** First run read-only
  `node scripts/migration-readiness.mjs --explain-checksums` against a
  sanitized ledger fixture and `npm run test:integration:diagnose:migrate`
  only against a verified disposable database. Use the guarded staging
  migration workflow for staging preflight/rehearsal. Review the populated
  upgrade and migration order before any separately approved write.
- **Pass/evidence:** All repository migrations are ordered and classified;
  no unexplained checksum, unfinished row, gap, unexpected schema, grant,
  function or Storage policy exists. Postflight matches the reviewed manifest
  and private-file access is limited to authorized members.
- **Stop/rollback:** An explanatory checksum report is not authorization.
  Never patch a migration ledger, delete data, bypass a gate or run hosted
  migrations from a local checkout. Stop on any unexpected row or schema
  difference; use the approved forward-recovery plan.

### 6. Account and tenant security

- **Access and target:** Auth/Supabase project administrator, security
  reviewer, dedicated synthetic owner/staff/revoked accounts and approved
  read-only database/Storage evidence.
- **Procedure:** Run `npm run audit:dependencies`, `npm test`,
  `npm run typecheck`, and the guarded staging E2E suite. In hosted staging,
  exercise verified email, safe redirects, reset, password protections,
  rate limits, concurrent sign-in, membership/session revocation, foreign
  clinic denial, private Storage and export boundaries.
- **Pass/evidence:** Current dependency audit has no policy-blocking
  vulnerabilities; revoked and foreign sessions are denied server-side;
  private files remain private and sanitized logs expose no sensitive fields.
  Retain dashboard settings and test-run evidence without secrets or records.
- **Stop/rollback:** Current master has two high dependency-audit entries
  addressed by held PR #654; the patched candidate audit is not a merge or
  hosted security acceptance. Do not make a bucket public, weaken TLS/auth,
  or enable a provider feature without owner/provider approval.

### 7. Monitoring and incident response

- **Access and target:** Owner, primary and backup responders, independent
  monitoring host operator and approved alert recipient. No patient or
  database credentials are required by the read-only health monitor.
- **Procedure:** Follow
  [PRODUCTION_MONITORING_RUNBOOK.md](../PRODUCTION_MONITORING_RUNBOOK.md).
  Verify scheduled cadence and missing-run escalation, dependency signals,
  primary/backup delivery and acknowledgement. Run the guarded alert drill
  only with the owner-approved test recipient and failure condition.
- **Pass/evidence:** Timestamped heartbeat stays within the approved cadence;
  an intentional isolated failure and missing heartbeat reach both responders
  with acknowledgement. Record workflow/monitor result, times and rollback
  decision.
- **Stop/rollback:** A healthy `/api/health` response is not a backup or
  incident-response pass. Do not alter production schedules, alert settings
  or traffic without approval. Stop the drill and restore the prior test
  condition if it could affect real traffic.

### 8. Platform operator access

- **Access and target:** Owner-approved dedicated platform operator, separate
  viewer/support grants, MFA recovery contact and reviewer. A clinic role
  alone must not grant platform access.
- **Procedure:** On the reviewed staging revision, verify dedicated sign-in,
  TOTP enrollment/challenge/recovery, AAL2, active grant, separate support
  allowlist, audit-write failure denial and immediate grant/session revocation.
  Use the `/platform-admin/sign-in` route and access runbook.
- **Pass/evidence:** Viewer and support-agent permissions are least-privilege;
  non-MFA, clinic-only, revoked and unrelated identities receive denial;
  every authorized/denied access decision is audited before protected data
  is read.
- **Stop/rollback:** Never grant patient access, impersonation, billing
  entitlement override or production access for the test. Revoke dedicated
  staging grants after evidence review; retain audit records.

### 9. Owner onboarding

- **Access and target:** Dedicated synthetic owner, email test recipient,
  approved staging Auth/billing and Test Mode access; no staff or patient
  personal data.
- **Procedure:** Complete registration and email verification, clinic
  creation, plan/trial authorization, profile, dentist/staff and chair
  configuration. Interrupt and resume the checklist; verify saved progress,
  optional first visit, staff and public booking steps, trial expiry and
  revoked membership handling on desktop/mobile.
- **Pass/evidence:** One clinic and trial are created once; progress survives
  interruption; dashboard remains accessible without requiring a patient or
  appointment; expired/revoked access follows policy. Record sanitized
  checkpoints and E2E report.
- **Stop/rollback:** Use only the approved synthetic owner and Test Mode.
  Inspect any partial clinic/mandate before retrying. Do not send email to
  real recipients, retain a mandate without approval or create real patients.

### 10. Publication and infrastructure

- **Access and target:** Accountable owner, qualified policy reviewer and
  authorized Vercel/Supabase/domain/mail billing administrators.
- **Procedure:** Review privacy, terms, refunds, cancellation, retention,
  export and tax treatment; confirm entity, contact routes, domain, branded
  mail, environment separation, backup, monitoring and rollback. Obtain
  written current vendor quotes and a cost/usage plan.
- **Pass/evidence:** Signed policy review, verified domains/mail, production
  safeguards, provider configuration, named owners and approved budget are
  recorded. No repository command can substitute for these artifacts.
- **Stop/rollback:** The budget remains ₹0 additional expenditure. Do not
  purchase, upgrade a plan, change production settings or publish unreviewed
  policy content. This gate is owner/provider/infrastructure-dependent.

### 11. Final hosted acceptance

- **Access and target:** Owner, staging deployment reviewer and dedicated
  synthetic OWNER/STAFF accounts for one clinic. Configure the restricted
  `e2e-staging` environment as described in
  [E2E_STAGING_RUNBOOK.md](../E2E_STAGING_RUNBOOK.md).
- **Procedure:** From reviewed `master`, manually run **Guarded Staging
  Playwright E2E** with the exact immutable Preview URL and full SHA. Keep
  resource mutations disabled unless separately approved for a disposable
  clinic. Complete the remaining manual clinical, booking, billing, admin
  and recovery cases separately.
- **Pass/evidence:** Exact deployment and staging target are verified;
  every required browser and manual case passes with zero required skips.
  Preserve workflow/report URLs, deployment SHA and sanitized evidence.
- **Stop/rollback:** Wrong target, stale SHA, real-clinic data or skipped
  mandatory test fails acceptance. Do not use production, branch aliases,
  live payments or migrations. Roll back only through the reviewed deployment
  procedure.

### 12. Operator workspace

- **Access and target:** Dedicated AAL2 viewer and support agent, a synthetic
  clinic/ticket set, independent reviewer and the required schema in staging.
- **Procedure:** Check clinic search/status/date filters and pagination;
  require a reason and explicit confirmation for suspension/reactivation;
  race two stale access transitions; inspect append-only audit history;
  exercise billing reconciliation, support filters/pagination, status
  transitions and audited replies. Verify failure and revoked-grant behavior.
- **Pass/evidence:** UI state matches the latest version; exactly one
  concurrent transition wins; support writes require support permission and
  persist one audit/reply; reconciliation labels local ledger comparison as
  non-provider evidence. No patient fields or unauthorized identities are
  exposed.
- **Stop/rollback:** Do not impersonate a clinic, read patient records or
  override entitlements. Keep activation flags disabled. On audit failure,
  stale state or mismatch, stop and preserve history.

### 13. Business reporting

- **Access and target:** Owner/finance reviewer, read-only Razorpay Test Mode
  dashboard and known synthetic cohort/payment fixtures.
- **Procedure:** Reconcile receipts, successful payments, recurring revenue,
  ARR, churn, trial conversion and onboarding counts to known local records
  and provider evidence. Review export permissions and fields.
- **Pass/evidence:** Totals match the documented cohort; estimates remain
  labelled as estimates; exports are permission-scoped, audited and exclude
  clinical/contact fields. Preserve sanitized aggregate calculations and
  provider reconciliation evidence.
- **Stop/rollback:** Local payment/webhook matching is not provider
  reconciliation. Do not infer settlement, edit a ledger or export
  production data. Escalate a mismatch to the owner and provider operator.

### 14. Commercial controls

- **Access and target:** Owner-approved staging viewer and separate
  AAL2-authorized control operator; migration reviewer and synthetic clinic.
- **Procedure:** With all controls initially disabled, verify versioned
  plan/promotion/coupon eligibility, feature-flag expiry, announcement
  visibility, tenant scope, audit history and rollback using disposable
  fixtures. Do not change published prices or accepted mandates.
- **Pass/evidence:** Defaults are off; authorization, expiry and reason checks
  hold; only the intended tenant sees the temporary feature; rollback appends
  history and restores the prior state.
- **Stop/rollback:** Do not activate production controls or change customer
  entitlements. Require the approved staging schema first; disable the test
  flag/campaign and verify the audit trail before ending.

### 15. Guidance and help

- **Access and target:** Synthetic clinic owner/staff, approved staging
  support operator and explicitly approved test recipient for any delivery.
- **Procedure:** Resume setup, reopen tutorials, search guides/FAQs, verify
  contextual routes and completion feedback, then test notification
  preferences and support conversation/status/reply.
- **Pass/evidence:** Progress persists; clinic links remain scoped; staff and
  revoked access behave correctly; requester sees only their own thread and
  notices; only the approved recipient receives a test message.
- **Stop/rollback:** Do not send to real recipients, expose operator identity
  or include patient details. Disable only the isolated test notification
  path if delivery is misrouted; preserve ticket/audit records.

### 16. Workspace quality and accessibility

- **Access and target:** Synthetic owner/staff and keyboard/screen-reader
  reviewer; staging URL and exact tested device/browser versions.
- **Procedure:** Execute the screen inventory below at 320/375px mobile,
  tablet and desktop widths. Cover navigation, forms, validation, loading,
  empty/error/success states, dialogs, tables, filtering, pagination,
  keyboard focus, contrast and tenant/permission-restricted routes.
- **Pass/evidence:** Every supported route renders without overflow or
  uncaught error; controls are keyboard-operable and labelled; required CRUD
  and permission cases pass with synthetic records. Record route, viewport,
  result and sanitized screenshot/test reference.
- **Stop/rollback:** Current component-level browser coverage is partial, not
  complete screen acceptance. Do not use real patient records or change
  production UI/settings. A route listing or successful build is not a pass.

### 17. Capacity

- **Access and target:** Reviewer, disposable synthetic PostgreSQL target and
  approved stop thresholds. Confirm the target is disposable before any
  workload; no production credentials.
- **Procedure:** Use the guarded **Synthetic Tenant Benchmark** workflow at
  10, 100, 1,000 and 10,000 synthetic clinics. Record concurrency, tenant
  assertions, p95/p99, errors, pool waits, query plans, runtime and cost.
- **Pass/evidence:** All tenant assertions pass, no errors or cross-tenant
  results occur, and measurements stay within owner-approved thresholds.
  Attach workflow evidence and distinguish SQL timing from application/API
  latency.
- **Stop/rollback:** Stop on first isolation failure, resource pressure,
  threshold breach or any sign the database is not disposable. Do not scale
  production, incur spend or claim hosted capacity from CI measurements.

## Local UI screen inventory and evidence status

The local Playwright configuration is component-isolated. The current 10
passing cases cover mobile navigation, checkout-expiry UI, help search,
registration wizard, setup help, clinic-access reason/confirmation controls,
product demo focus/scroll behavior and workspace-header controls. They do not
authenticate to a clinic or platform account and do not exercise live CRUD.
The hosted E2E configuration lists 17 cases; it requires the protected
staging environment and synthetic credentials.

| Screen family                        | Current route inventory                                                                                                                             | Local evidence                                                                                                       | Hosted acceptance still required                                                                                                          |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Public and identity                  | `/`, `/register`, `/login`, `/forgot-password`, `/reset-password`, `/auth/callback`, `/clinics`, `/book/[slug]`, `/portal`, `/portal/auth/callback` | Registration component validation/draft and public booking/marketing smoke coverage only                             | Confirmed email, redirects, recovery, portal, booking and revocation on staging                                                           |
| Clinic setup                         | `/onboarding`, `/clinic/[clinicId]/setup`, `/clinic/[clinicId]/settings/profile`, `/settings/hours`, `/settings/staff`, `/settings/team`            | Registration wizard and setup-help component tests                                                                   | Full owner/staff setup persistence, interruption, authorization and mobile journey                                                        |
| Dashboard and navigation             | `/clinic/[clinicId]`, workspace header, all clinic navigation sections                                                                              | Navigation component at 320/375/768px; header at 320/375/768/1280px                                                  | Authenticated route access, loading/error/empty states and role boundaries                                                                |
| Patients and clinical                | `/patients`, `/patients/new`, `/patients/[patientId]`, edit, clinical records, odontogram, prescriptions, treatments, estimates and receipts        | Product-demo component only; no Patient360 or clinical CRUD browser pass                                             | Synthetic patient CRUD, authorization, data consistency, duplicate/concurrent submits and privacy                                         |
| Appointments and resources           | `/appointments`, public booking, dentists/chairs, calendar and schedule resources                                                                   | Navigation component; hosted E2E contains read-only schedule checks and an opt-in resource mutation                  | Synthetic create/update/cancel, duplicate/concurrent behavior and owner/staff denial                                                      |
| Billing and finance                  | clinic billing, history, notifications, patient ledger, expenses, cashbook, payouts, payables and finance reports                                   | Unit tests for local billing/recovery/reconciliation logic                                                           | Provider-correlated lifecycle, access restrictions, receipts/refunds, filters and hosted error recovery                                   |
| Insurance and files                  | insurance overview, providers, policies, claims and pre-authorizations                                                                              | Unit/security coverage; no authenticated browser journey                                                             | Private Storage access, revoked/foreign denial, create/update workflow and hosted migration evidence                                      |
| Clinic operations                    | inventory, batches, procurement, equipment, dental lab, sterilisation, leads, HR attendance/reports/leave, branches and trends                      | Navigation and unit tests only                                                                                       | Authenticated workflows, role boundaries, validation, empty/error states and safe concurrent updates                                      |
| Follow-up, support and notifications | recalls, clinic support, notifications, message templates                                                                                           | Local help/navigation tests; server-side support unit tests                                                          | Requester-only thread, operator permissions, audited reply, delivery and revocation                                                       |
| Reports and analytics                | clinic reports, branch reports/trends and exports                                                                                                   | Unit tests for report helpers                                                                                        | Known-cohort/provider reconciliation, export authorization and exclusion of sensitive fields                                              |
| Platform operations                  | `/platform-admin/sign-in`, overview, clinics, receipts, audit, support, campaigns and `/api/platform-admin/exports/clinics`                         | 40 focused operator unit/security tests plus the reason/confirmation browser regression; no authenticated screen run | AAL2 sign-in/recovery, filters, pagination, audited suspension/replies, reconciliation, least privilege and no patient/entitlement access |
| Public product/help                  | `/product`, contact, demo, FAQ, features, legal and pricing                                                                                         | Help, product demo and marketing component/browser tests                                                             | Current content/policy approval, keyboard/responsive review and approved contact delivery                                                 |

This inventory is a route-family checklist, not a declaration that all screens
passed. The build route list and local component tests do not establish hosted
CRUD, loading/error behavior, cross-clinic denial, screen-reader acceptance or
provider behavior.

## Current command reference

Run local-only checks from the reviewed checkout:

```powershell
npm test
npm run test:e2e:browser
npm run typecheck
npm run lint
npm run db:validate
npm run format:check
npm run audit:dependencies
npm run build
```

`npm run test:e2e` is not a local browser substitute: it requires
`PLAYWRIGHT_BASE_URL` and approved synthetic staging credentials. Use the
manual guarded workflows and runbooks above for hosted acceptance. Never set
production environment variables to make a local command pass.
