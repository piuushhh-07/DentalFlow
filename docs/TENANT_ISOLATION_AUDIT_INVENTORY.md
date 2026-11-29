# Tenant isolation audit inventory

## Purpose

Provide a repeatable review plan for proving that one clinic cannot read or mutate another clinic's data. This is an audit worklist, not a claim that tenant isolation has been fully verified.

## Current evidence already present in the repository

- Shared server-side membership and role guards are documented in `docs/OWNER_STAFF_PERMISSION_MATRIX.md` and implemented through `requireClinicMembership` / `requireClinicRole`.
- `tests/integration/database-workflows.test.ts` contains synthetic two-clinic checks using authenticated Supabase clients and Prisma verification. It covers multiple patient, clinical, prescription, insurance, financial, and reporting paths.
- The integration test file explicitly refuses to run unless `DENTALFLOW_INTEGRATION_RUNNER=verified-disposable-supabase-target`; the supported entry point is `npm run test:integration`.
- `docs/TENANT_ACCESS_SURFACE_CATALOG.md` catalogs 30 Server Action modules with 105 exported actions, plus 3 API route files / 5 HTTP handlers. PR #232 adds an automatic source scan to keep the module inventory current. This is an export inventory, not an action-by-action authorization proof.
- `docs/TENANT_RAW_SQL_INVENTORY.md` lists 15 production source files using Prisma `$queryRaw` and/or `$executeRaw`, including advisory locks, row locks, aggregates, and insurance Storage cleanup queue operations. The catalog is discovery evidence only; each statement still requires query-by-query review for clinic predicates, lock-key scope, joins, and mutation ownership.
- Insurance document access also uses the private Supabase Storage bucket `dentalflow-insurance-private`; database row isolation alone does not prove object isolation.
- Read-only staging and production snapshots in `docs/STAGING_SECURITY_AUDIT_2026-11-28.md` and `docs/PRODUCTION_SECURITY_AUDIT_2026-11-28.md` found 69/69 public tables with RLS enabled in each environment, but `billing_plan_versions`, `billing_payments`, and `clinic_subscriptions` still have effective Data API grants for `anon`, `authenticated`, and `service_role`. Migration `20261125203000_revoke_billing_data_api_grants` is pending in both environments. Do not apply it without explicit approval and a reviewed runtime-access plan.
- The production SQL inspection session was `postgres`; the deployed Prisma runtime role/connection path remains unverified.
- The insurance Storage authorization RPC `can_access_insurance_storage_object` is a `SECURITY DEFINER` function callable by authenticated users. It is used by Storage policies and checks membership, clinic, claim, document, and path relationships; it must be tested directly, not blindly revoked.
- PR #222 adds a guarded two-clinic test rejecting public booking requests that use another clinic's dentist/chair IDs. PR #224 adds gated direct-RPC assertions for owning-clinic allow, cross-clinic deny, anonymous execute denial, malformed/unknown path denial, and revoked-member denial. These assertions are test coverage only until the hosted disposable integration suite is run.
- PR #225 adds a manual, master-only disposable-Supabase integration workflow with explicit confirmation and hard blocks for the known production/staging project refs. It requires the `disposable-integration` environment secrets and two synthetic Auth users; it has not yet been run.

## Audit inventory — complete before launch

### Server Actions

- **Required inventory:** Every exported action under `src/features/**/actions.ts`; record its clinic source, guard, role, and repository calls.
- **Required proof:** Cross-clinic read/write tests at the action boundary, including forged clinic and record IDs.
- **Current state:** The 30-module / 105-export inventory exists in `docs/TENANT_ACCESS_SURFACE_CATALOG.md`; PR #232 enforces module discovery in CI. Per-export authorization, trusted clinic source, role, and linked-record query review is not complete.

### Server-rendered pages and loaders

- **Required inventory:** Every clinic page and server component that reads tenant data.
- **Required proof:** A user from clinic B cannot load clinic A records by changing route/query identifiers.
- **Current state:** PR #231 catalogs 29 clinic-scoped page/export handlers plus health and Auth callback routes. This is static discovery only; each loader's trusted clinic source, guard, role, and linked-record query still requires review.

### Route handlers and API endpoints

- **Required inventory:** Every `src/app/api/**/route.ts` handler, including cron and webhook routes.
- **Required proof:** Correct authentication model; tenant scope derived from trusted server context, not caller-supplied clinic IDs.
- **Current state:** The catalog identifies 3 API route files / 5 handlers; complete call-path, tenant-ownership, and failure-mode review remains pending.

### Prisma repositories

- **Required inventory:** Every read, create, update, delete, aggregate, nested relation, and transaction.
- **Required proof:** Clinic scope on the parent and all linked records; composite relations prevent cross-clinic links.
- **Current state:** Partially covered by integration tests.

### Raw SQL

- **Required inventory:** Every `$queryRaw` / `$executeRaw` call, including CTEs, unions, joins, and subqueries.
- **Required proof:** Clinic predicate applied to every tenant-owned source; adversarial two-clinic fixture returns only the selected clinic.
- **Current state:** 15 production source files are catalogued and selected aggregate/lock/cleanup queries preliminarily inspected. This is not a complete statement-by-statement review.

### Supabase browser and REST access

- **Required inventory:** Every browser-client table operation and RPC.
- **Required proof:** Authenticated Clinic B cannot select, insert, update, or delete Clinic A rows; policy behavior verified on disposable hosted Supabase.
- **Current state:** PR #213 tests no Data API grants on 28 clinic-data tables; read-only staging/production audits identify three billing-table grant drifts; browser table/RPC matrix is still incomplete.

### Supabase Storage

- **Required inventory:** Every bucket, upload/download/list/delete/sign operation, and path builder.
- **Required proof:** Cross-clinic object read/write/delete denied; malformed paths, wrong claim/document IDs, MIME/size constraints, and cleanup failures tested.
- **Current state:** Insurance bucket has targeted upload/read/delete coverage and PR #224 direct-RPC assertions for allow/deny, anonymous, malformed/unknown path, and revoked membership. Hosted disposable execution, actual bucket settings/policies, MIME/size enforcement, cleanup failure/replacement recovery, and complete bucket inventory remain pending.

### Background jobs and integrations

- **Required inventory:** Cron, WhatsApp, payment webhooks, scheduled tasks, and retries.
- **Required proof:** Authentication before work; clinic ownership revalidated at execution; idempotency and stale-claim behavior tested.
- **Current state:** Selected WhatsApp and Razorpay cases are covered; PR #216 hardens webhook body limits and PR #220 fixes advisory-lock result handling. Full scheduled-job, provider outage, and end-to-end retry evidence remains incomplete.

### Membership lifecycle

- **Required inventory:** Invite, role change, revoke, clinic switch, and multi-clinic membership.
- **Required proof:** Revocation and downgrade take effect on the next request; role is re-read server-side.
- **Current state:** Some focused tests exist; full action-level matrix pending.

### Database roles and RLS

- **Required inventory:** Actual production-equivalent runtime role, grants, policies, and owner/bypass attributes.
- **Required proof:** Two-clinic tests run with the same role and connection path used by the deployed app; direct REST and Prisma behavior both recorded.
- **Current state:** Staging and production SQL inspection sessions reported `postgres`; this does not establish the deployed Prisma runtime role. The three billing-table grants remain present until the pending migration is explicitly approved and applied.

## Review procedure

1. Enumerate files and exported entry points for each surface above. Keep a path, operation, clinic-identity source, authorization guard, and test reference for every entry.
2. Trace the clinic ID from the authenticated membership to the final database or Storage operation. Treat IDs from form data, URL parameters, client state, and cached objects as untrusted.
3. For every tenant-owned record, test both positive access within the clinic and negative access from a second clinic. Include read, create, update, and delete where the operation exists.
4. For linked records, attempt mismatched combinations (for example, a Clinic A patient with a Clinic B plan, claim, document, appointment, or payment).
5. Review every raw SQL statement independently. Parameterization prevents injection; it does not provide tenant isolation.
6. Run the disposable Supabase integration target with two independent authenticated clinic users and the production-equivalent runtime role. Record the exact environment/role characteristics without recording secrets.
7. Verify Storage policies against real bucket configuration and object paths. Do not infer object isolation from database RLS.
8. Record failures as blocking defects. Do not weaken assertions to accept silent no-ops unless the API contract explicitly defines that behavior.

## Exit criteria

- Every exported Server Action, route handler, server-side tenant read, raw SQL statement, browser table operation, and Storage operation has an inventory entry.
- Every tenant-owned operation has an explicit authorization/scope explanation and an appropriate two-clinic test or a documented reason it is not applicable.
- The disposable hosted integration suite passes with production-equivalent credentials and roles.
- RLS policies, grants, and runtime-role attributes have been inspected in the target environment.
- Independent review confirms that the inventory is complete and that no production migration or policy change was required merely to make the tests pass.

## Important limitations

This document records the current review plan and known evidence only. It does not certify production tenant isolation, prove that all routes/actions have been enumerated, or replace a production-equivalent integration run. No production database, policy, role, or environment setting is changed by this document.
