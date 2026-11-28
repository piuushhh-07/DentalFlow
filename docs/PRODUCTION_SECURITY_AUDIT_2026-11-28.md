# DentalFlow Production Security Snapshot — 2026-11-28

**Environment inspected:** Supabase project `dentalflow-production`  
**Inspection type:** Read-only project metadata, role/grant catalog, RLS/policy catalog, migration ledger, Storage metadata, and security-advisor queries  
**Production changes:** None. No SQL writes, migrations, grants, policies, Auth settings, Storage objects, provider calls, or user records were modified or accessed.

## 1. Project and schema snapshot

- Project status: `ACTIVE_HEALTHY`.
- PostgreSQL: 17.12.
- Public tables returned by Supabase metadata: **69**.
- Tables with RLS enabled: **69 / 69**.
- Tables with RLS disabled: **0**.
- Public-schema policies: **3**.
- Storage-schema policies: **3**.
- Applied Prisma migration rows: **53**.
- Latest completed Prisma migration: `20261121150000_revoke_remaining_clinic_api_grants`.

The Supabase security advisor reports 66 `rls_enabled_no_policy` informational findings. These need to be interpreted together with effective table grants. No-policy tables are expected to be inaccessible through the Data API when the API roles have no table privileges; RLS enabled alone is not proof of isolation.

## 2. Billing Data API grants — **P0 BLOCKER**

A read-only effective-privilege check across the 28 clinic-data tables found that exactly three tables still have table-level privileges for all three Data API roles:

- `public.billing_plan_versions`
- `public.billing_payments`
- `public.clinic_subscriptions`

For each of these tables, `anon`, `authenticated`, and `service_role` have effective `SELECT`, `INSERT`, `UPDATE`, `DELETE`, and `TRUNCATE` privileges. The table ACLs also include `REFERENCES`, `TRIGGER`, and PostgreSQL 17 `MAINTAIN`.

The three public RLS policies in production are SELECT-only:

- `billing_plan_versions_read_available`: authenticated users may read rows where `availableForSale = true`.
- `billing_payments_read_owner`: authenticated owners may read payments belonging to their clinic.
- `clinic_subscriptions_read_owner`: authenticated owners may read subscriptions belonging to their clinic.

No public INSERT/UPDATE/DELETE policies were present for these tables in the inspected snapshot. This means the browser roles remain subject to RLS, but the table grants are broader than the server-only Prisma architecture requires. The `service_role` has `BYPASSRLS` and table privileges; it must remain server-only and secret.

The current master repository contains:

`prisma/migrations/20261125203000_revoke_billing_data_api_grants/migration.sql`

It revokes all privileges on these three tables from `anon`, `authenticated`, and `service_role`. The production Prisma migration ledger does **not** contain that migration: the latest completed migration is `20261121150000_revoke_remaining_clinic_api_grants`.

**Required action:** this migration is pending in production. Do not apply it automatically. Review it against the deployed application's actual Prisma connection role and any intended direct Data API use, then obtain explicit approval for a production migration window. After approval and application, rerun the exact grant query, billing browser-RLS tests, and guarded integration suite. Until then, the no-grants state is not verified in production.

This is an observed production configuration gap relative to current master, not evidence that a cross-clinic row read or write has already succeeded. RLS policies and the lack of write policies still constrain browser roles. The grant drift must nevertheless be closed before the P0 launch gate can pass.

## 3. Role and connection limitations

The read-only Supabase SQL tool session reported `current_user = postgres` and `session_user = postgres`. The role catalog showed:

- `anon` and `authenticated`: no superuser or BYPASSRLS attribute.
- `service_role`: BYPASSRLS, no login.
- `postgres`: BYPASSRLS, login.
- `authenticator`: login, no BYPASSRLS.

This describes the inspection session and database role catalog only. It does **not** establish which database role or connection path the deployed DentalFlow Prisma runtime uses. That must be verified separately from deployment configuration without exposing secrets.

## 4. Insurance Storage snapshot

The private bucket `dentalflow-insurance-private` exists in production:

- `public = false`.
- File-size limit: 10 MiB.
- Allowed MIME types: PDF, JPEG, PNG.

Three Storage policies were found on `storage.objects`: SELECT/read, INSERT/upload, and DELETE/cleanup, each gated by `can_access_insurance_storage_object`.

The helper `public.can_access_insurance_storage_object(object_name text, access_mode text)` is `SECURITY DEFINER`, sets an empty `search_path`, validates the four-part UUID/file path, and checks the caller's active non-revoked clinic membership and matching claim/document ownership. It is executable by `authenticated`, not `anon`; the Supabase security advisor flags it because authenticated users can call this SECURITY DEFINER function through the public RPC endpoint.

The helper appears to support the Storage policies, but direct RPC exposure needs a focused security review. Do not revoke or change it blindly because the Storage policies currently depend on it. No Storage objects were accessed or changed.

## 5. Supabase security-advisor findings

- **66** RLS-enabled tables with no policy (INFO): reconcile with the effective grants.
- **1** authenticated-executable SECURITY DEFINER function warning: `can_access_insurance_storage_object`.
- The same leaked-password protection warning was not present in the returned production security-advisor result.

## 6. Follow-up and safety boundary

1. Review the pending `20261125203000_revoke_billing_data_api_grants` migration and the deployed Prisma runtime role.
2. Obtain explicit approval before applying any production migration. Until approval, leave production unchanged.
3. Re-run effective grants and billing RLS tests after an approved migration.
4. Verify the actual deployed Prisma runtime role and connection path using configuration metadata, not secret values.
5. Test the Storage authorization helper through Storage and direct RPC paths with same-clinic, cross-clinic, malformed-path, revoked-member, and unknown-object cases.
6. Keep production payments, refunds, WhatsApp sends, scheduled live delivery, and production environment changes disabled without separate explicit approval.

This snapshot is read-only evidence, not a production tenant-isolation certification. The guarded two-clinic integration suite and independent review remain outstanding.

## 7. Follow-up read-only verification — 2026-11-28

A second read-only check was performed against both the production project `dentalflow-production` and staging project `dentalflow-staging`.

### Effective billing grants rechecked

For each of the three tables above, `has_table_privilege` returned `true` for **SELECT, INSERT, UPDATE, DELETE, and TRUNCATE** for each of `anon`, `authenticated`, and `service_role` in **both** projects (9 table/role combinations per environment). The query's own session reported `current_user = postgres` and `session_user = postgres` in both projects.

### Prisma migration ledger rechecked

A read-only query of `public."_prisma_migrations"` confirmed that the latest completed migration visible in production remains `20261121150000_revoke_remaining_clinic_api_grants`. The latest completed migration visible in staging is `20261121120000_indian_insurance_policy_fields` (the subsequent `20261121150000_revoke_remaining_clinic_api_grants` row is also present). The target migration `20261125203000_revoke_billing_data_api_grants` is not applied in either environment.

### Runtime-role observation remains inconclusive

A read-only `pg_stat_activity` snapshot in both environments showed system/service sessions (`authenticator` / PostgREST, `pgbouncer`, `mgmt-api`, `pg_net`, and `supabase_admin`) but no identifiable DentalFlow Prisma/Vercel application connection at the instant queried. Vercel environment-variable metadata confirms that `DATABASE_URL` and `DIRECT_URL` are configured for Production and Preview, but their secret values were not retrieved or inspected. The presence of these variables does not identify the database login role or prove the deployed application's actual connection path.

**Conclusion:** the runtime role/connection path remains **UNVERIFIED**. Do not infer it from this `postgres` inspection session, environment-variable names, or the existence of a server-side service-role key. Keep the billing grant migration unapplied until the runtime connection role, pooling mode, and server-only access requirements are independently established and the user explicitly approves the migration window.

No database state was modified by these checks.

## 8. Supabase Security Advisor and full-public-table grant sweep — 2026-11-28 17:25 UTC

### Full public-table Data API grant sweep

A read-only sweep of every ordinary table in `public` in both production and staging checked effective SELECT, INSERT, UPDATE, DELETE, and TRUNCATE privileges for `anon`, `authenticated`, and `service_role`.

- The only tables with any of those effective privileges in either environment were `billing_plan_versions`, `billing_payments`, and `clinic_subscriptions`.
- For each of those three tables, all five checked privileges were effective for all three roles in both environments.
- No other `public` table in the sweep returned an effective privilege for those three API roles.

This confirms the current grant drift is concentrated in those three billing tables, rather than the 66 tables reported by the informational RLS-without-policy lint. It does not validate Prisma runtime access or replace the 28-table PR #213 regression test.

### Security Advisor findings

Both production and staging reported **66 INFO** findings named `rls_enabled_no_policy`. The listed tables have RLS enabled but no policies; the full grant sweep above found no effective table privileges for `anon`, `authenticated`, or `service_role` on those 66 tables. Treat these as intentional server-only/no-Data-API access only after the deployed Prisma role is verified; the finding alone is not a tenant-isolation failure.

Both environments also reported one **WARN** finding for `public.can_access_insurance_storage_object(text,text)`, a `SECURITY DEFINER` function executable by `authenticated` through the Supabase RPC endpoint. A separate read-only function-privilege query confirmed `EXECUTE` is granted to `authenticated`, but not to `anon` or `service_role`. The checked-in function definition sets an empty search path, validates the exact four-segment object path and UUID/file extension format, and requires an active, non-revoked membership plus matching clinic, claim, document, and access-mode conditions. PR #224 adds direct RPC authorization assertions, but hosted disposable-Supabase execution is still unverified. Keep this warning documented and re-review the function whenever its definition or Storage policies change; do not remove the intended authenticated RPC path without replacing the Storage authorization mechanism.

Staging additionally reported **WARN** `auth_leaked_password_protection`: leaked-password protection is disabled. Production did not return that finding in this snapshot. Enabling the setting is a Supabase Auth configuration change and has not been performed; include it in the staging/production security configuration checklist and verify behavior before paid rollout.

Advisor remediation references:

- [RLS enabled without policy](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- [Authenticated SECURITY DEFINER function executable](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [Leaked password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

All SQL checks in this section were SELECT-only. No database, Auth, policy, grant, or configuration state was modified.

## 9. Full Prisma migration-ledger comparison — 2026-11-28

A read-only comparison was performed between the repository's migration directories and the completed, non-rolled-back rows in `public."_prisma_migrations"` in both production and staging.

- Repository: **55** Prisma migration directories.
- Production: **53** successful migrations.
- Staging: **53** successful migrations.
- Database-only migration names: **none** in either environment.
- Pending repository migrations in both environments:
  1. `20261125100000_index_uncovered_foreign_keys`
  2. `20261125203000_revoke_billing_data_api_grants`

### Pending migration 1 — foreign-key covering indexes

`20261125100000_index_uncovered_foreign_keys` contains **18** `CREATE INDEX IF NOT EXISTS` statements across 13 tables. A read-only `pg_indexes` check found none of the 18 named indexes already present in either environment, so the migration would create all 18 indexes.

At the time queried, production table statistics reported zero estimated live rows for all 13 affected tables; staging reported five estimated rows in `patient_leads`, three in `vendor_bills`, and zero in the other affected tables. Relation sizes were small (24–112 kB). This suggests a small initial data volume, but the migration uses ordinary `CREATE INDEX`, not `CREATE INDEX CONCURRENTLY`; DDL locks and write blocking must still be considered before applying it.

### Pending migration 2 — billing Data API grants

`20261125203000_revoke_billing_data_api_grants` revokes all table privileges from `anon`, `authenticated`, and `service_role` on `billing_plan_versions`, `clinic_subscriptions`, and `billing_payments`. Section 8 records that these roles currently retain SELECT/INSERT/UPDATE/DELETE/TRUNCATE privileges on all three tables in both environments.

The source tree uses the Supabase service-role client for Auth Admin operations; Prisma uses `DATABASE_URL` / `DIRECT_URL`, and the example environment documents a `postgres` pooler login. This describes the intended configuration only. The deployed Vercel secret values were not read, and no identifiable app connection appeared in the instantaneous `pg_stat_activity` snapshots. The deployed Prisma role therefore remains unverified.

### Historical rolled-back attempts

The migration ledger contains historical rolled-back attempts, but each checked migration name also has a successful completed attempt:

- Production: `20261102020000_treatment_estimates` — one rolled-back attempt and one successful attempt.
- Staging: `20261114090000_patient_archive` and `20261118170000_patient_lead_conversion` — each has one rolled-back attempt and one successful attempt.

These are recovered historical failures, not currently pending migrations. The current pending set is exactly the two migrations listed above.

**Safety:** all queries in this section were read-only. No migrations were applied, resolved, marked applied, or otherwise modified. Both pending migrations remain disabled until the user explicitly approves an environment-specific migration window after role verification and preflight review.
