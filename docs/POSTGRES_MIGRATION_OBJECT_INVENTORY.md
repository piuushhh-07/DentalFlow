# PostgreSQL Migration Object Inventory

**Baseline:** `master` after PR #315 formatting fix.  
**Scope:** Static scan of all 57 current Prisma migration directories and their `migration.sql` files, with targeted review of non-table PostgreSQL objects and Storage authorization.  
**Status:** Complete migration-file coverage for this repository snapshot; static inventory only, not a live schema dump, effective-privilege report, or security certification.

## Why this inventory exists

The Prisma model/table inventory does not describe all database objects that the deployed application depends on. PostgreSQL functions and triggers may execute during ordinary Prisma writes; Storage policies invoke authorization functions; and a private schema can be intentionally hidden from the Supabase Data API. Runtime-role design must account for these dependencies rather than granting table access alone.

## Identified functions and triggers

### Insurance workflow

Source: `prisma/migrations/20261016220000_insurance_management_mvp/migration.sql`

| Function                                                 | Trigger(s) / purpose                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `public.prevent_insurance_audit_mutation()`              | `insurance_activities_immutable`, `insurance_payments_immutable` — prevent mutation of audit/payment history |
| `public.guard_insurance_payment_amount()`                | `insurance_payments_amount_guard` — validate insurance payment amounts                                       |
| `public.guard_insurance_claim_status()`                  | `insurance_claim_status_guard` — enforce claim status transitions                                            |
| `public.can_access_insurance_storage_object(text, text)` | Called by the three insurance Storage policies; `SECURITY DEFINER` helper                                    |

The initial insurance migration revokes PUBLIC execution on the Storage authorization helper and grants execution to `authenticated`. Its function body uses `SECURITY DEFINER` and an empty search path. Do not assume the other trigger functions have equivalent effective grants; inspect their exact ACLs in each target environment.

Storage policies created by this migration:

- `insurance_documents_private_read`
- `insurance_documents_private_upload`
- `insurance_documents_private_cleanup`

### Digital prescriptions

Source: `prisma/migrations/20261102010000_digital_prescriptions/migration.sql`

| Function                                                 | Trigger(s) / purpose                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `public.prevent_digital_prescription_mutation()`         | `digital_prescriptions_immutable`                                                   |
| `public.prevent_finalized_prescription_child_mutation()` | `digital_prescription_medicines_immutable`, `digital_prescription_audits_immutable` |
| `public.require_complete_digital_prescription()`         | Constraint trigger `digital_prescriptions_complete_before_commit`                   |

This migration enables RLS on the four prescription tables, revokes table privileges from PUBLIC and the Supabase API roles, and revokes PUBLIC execution on the three trigger functions. It does not establish the privileges required by the Prisma runtime role; those must be checked separately.

### Treatment estimates

Source: `prisma/migrations/20261102020000_treatment_estimates/migration.sql`

| Function                                             | Trigger(s) / purpose                                                        |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| `public.prevent_treatment_estimate_mutation()`       | `treatment_estimates_immutable`                                             |
| `public.prevent_treatment_estimate_child_mutation()` | `treatment_estimate_lines_immutable`, `treatment_estimate_audits_immutable` |
| `public.require_complete_treatment_estimate()`       | Constraint trigger `treatment_estimates_complete_before_commit`             |

This migration enables RLS on the estimate tables, revokes table privileges from PUBLIC and the Supabase API roles, and revokes PUBLIC execution on the trigger functions. Runtime-role compatibility remains unverified.

## Insurance Storage helper relocation

Source: `prisma/migrations/20261130100000_move_insurance_storage_authorizer_private/migration.sql`

The migration:

- Creates schema `private`.
- Revokes schema privileges from PUBLIC, `anon`, and `service_role`.
- Grants schema USAGE to `authenticated`.
- Creates `private.can_access_insurance_storage_object(text, text)` as a `SECURITY DEFINER` function with an empty search path.
- Revokes PUBLIC execution on the private helper and grants EXECUTE to `authenticated`.
- Alters the three named Storage policies to call the private helper.
- Drops `public.can_access_insurance_storage_object(text, text)`.

The migration is pending according to the previously recorded environment migration checks. Do not assume the private helper is active in staging or production until each migration ledger and policy definition is verified independently. Do not expose the `private` schema through Supabase Data API settings.

## Runtime-role implications

1. Trigger execution is part of the table write path. A role's ability to insert/update a table does not by itself prove that all trigger-function dependencies and ACLs behave as intended.
2. A `SECURITY DEFINER` function requires a separate review of owner, search path, EXECUTE grants, and all objects it can access.
3. Storage policy evaluation uses Supabase API roles and is distinct from the Prisma server-side connection. Do not conflate the two privilege paths.
4. Revoking privileges from `anon`, `authenticated`, or `service_role` does not tell us what the Vercel Prisma runtime role can do.
5. A trigger firing on a Prisma write is not proof that the runtime role can bypass or satisfy RLS; verify using the exact role and transaction path in a disposable environment.

## Remaining inventory work

- Scan all 57 current Prisma migration files for every function, procedure, trigger, policy, sequence, view, schema, extension, default privilege, grant, and revoke. The object names above are the targeted objects confirmed in the inspected migration excerpts, not a claim of exhaustiveness.
- Capture function owners, volatility, language, SECURITY DEFINER status, configured search_path, EXECUTE ACLs, and dependent relations.
- Capture trigger timing/events, enabled state, constraint/deferred status, and affected tables.
- Capture policy command, roles, USING/WITH CHECK expressions, and exact referenced helper function.
- Inspect PostgreSQL sequences and identity/serial defaults for required USAGE/SELECT privileges.
- Query effective ACLs in staging and production using read-only catalog queries, while separately identifying the actual deployed Prisma runtime identity.
- Test the real write paths against a disposable Supabase project with production-equivalent runtime privileges before any staging change.

## Safety

No SQL, migrations, database roles, grants, policies, secrets, or environment variables were changed for this document. Do not apply pending migrations or change production privileges as part of this inventory.

## Full migration-file scan (57 of 57)

The repository's `prisma/migrations` directory contained 57 migration directories at the scanned `master` baseline. All 57 corresponding `migration.sql` files were fetched and scanned. The following are **statement-occurrence counts**, not counts of unique live database objects; an object can be created, replaced, altered, or dropped across multiple migrations.

| SQL statement pattern                            | Occurrences  |
| ------------------------------------------------- | ----------: |
| `CREATE TABLE`                                   |           68 |
| `ALTER TABLE`                                    |          203 |
| `CREATE [UNIQUE] INDEX`                          |          335 |
| `DROP INDEX`                                     |            1 |
| `ADD CONSTRAINT`                                 |          123 |
| `CREATE TYPE`                                    |           53 |
| `CREATE FUNCTION` / `CREATE OR REPLACE FUNCTION` |           13 |
| `DROP FUNCTION`                                  |            1 |
| `CREATE TRIGGER` / `CREATE CONSTRAINT TRIGGER`   |           12 |
| `CREATE POLICY`                                  |            8 |
| `DROP POLICY`                                    |            2 |
| `ALTER POLICY`                                   |            3 |
| `ENABLE ROW LEVEL SECURITY`                      |           69 |
| `FORCE ROW LEVEL SECURITY`                       |            0 |
| `GRANT` statements                               |            6 |
| `REVOKE` statements                              |           55 |
| `CREATE SCHEMA`                                  |            2 |

The statement scan found no `CREATE PROCEDURE`, `CREATE VIEW` / `CREATE MATERIALIZED VIEW`, `CREATE SEQUENCE`, or `CREATE EXTENSION` statements in the scanned migration files. This does not rule out objects created outside Prisma migrations, objects inherited from the Supabase platform, or objects created through dynamic SQL that a simple declaration scan cannot recognize.

### Complete migration directory coverage

All of the following migration directories were included in the scan:

1. `20261015000000_initial`
2. `20261015010000_preventive_recall_completion_and_deduplication`
3. `20261015020000_follow_up_message_lookup_index`
4. `20261015030000_manual_whatsapp_confirmation`
5. `20261015040000_message_confirmation_consistency`
6. `20261015050000_opened_at_is_optional`
7. `20261015060000_treatment_plan_completion_timestamp`
8. `20261015070000_clinic_report_indexes`
9. `20261016220000_insurance_management_mvp`
10. `20261018010000_treatment_financial_management`
11. `20261020120000_appointments`
12. `20261020152000_insurance_workflow_completion`
13. `20261020160000_insurance_document_ai`
14. `20261024130000_treatment_finance_row_level_security`
15. `20261024150000_unique_active_appointment_per_treatment_visit`
16. `20261024160000_subscription_billing_foundation`
17. `20261025100000_insurance_storage_exact_delete`
18. `20261026120000_odontogram`
19. `20261026130000_dental_clinical_records`
20. `20261102010000_digital_prescriptions`
21. `20261102020000_treatment_estimates`
22. `20261102100000_schedule_resources_and_booking_requests`
23. `20261106190000_dentist_staff_profiles_and_permissions`
24. `20261109230000_clinic_membership_revocation`
25. `20261111190000_lock_down_staff_tables_and_storage_rpc`
26. `20261111200000_optimize_owner_billing_rls_policies`
27. `20261111210000_add_missing_foreign_key_indexes`
28. `20261111220000_fix_foreign_key_index_order`
29. `20261111230000_revoke_insurance_storage_for_inactive_memberships`
30. `20261112000000_clinic_inventory`
31. `20261112010000_clinic_expense_management`
32. `20261112020000_clinic_working_hours`
33. `20261114090000_patient_archive`
34. `20261116150000_billing_scheduled_plan_changes`
35. `20261116170000_dental_lab_management`
36. `20261116190000_inventory_procurement`
37. `20261116210000_sterilisation_infection_control`
38. `20261116220000_equipment_maintenance`
39. `20261117180000_daily_cash_register`
40. `20261117183000_vendor_bills_payables`
41. `20261117190000_dentist_payouts`
42. `20261117193000_staff_attendance_register`
43. `20261117200000_staff_leave_management`
44. `20261118100000_patient_appointment_cancellation_requests`
45. `20261118160000_patient_lead_crm`
46. `20261118170000_patient_lead_conversion`
47. `20261118170500_patient_lead_conversion_fields`
48. `20261118180000_patient_lead_activity_timeline`
49. `20261118190000_multi_branch_clinic_groups`
50. `20261120230000_finance_payment_idempotency_and_rls`
51. `20261121120000_indian_insurance_policy_fields`
52. `20261121120000_secure_clinic_operations_tables`
53. `20261121150000_revoke_remaining_clinic_api_grants`
54. `20261125100000_index_uncovered_foreign_keys`
55. `20261125203000_revoke_billing_data_api_grants`
56. `20261129100000_dentist_payout_payment_idempotency`
57. `20261130100000_move_insurance_storage_authorizer_private`

### Inventory interpretation and limits

- The 69 RLS-enable statements are migration operations, not proof that the live database currently has exactly 69 RLS-enabled relations. Confirm live state from PostgreSQL catalogs in each environment.
- No migration in this snapshot issues `FORCE ROW LEVEL SECURITY`; tables with RLS enabled can still be bypassed by superusers, roles with `BYPASSRLS`, and table owners unless other controls apply.
- Policy counts are operation counts. Policy definitions can be replaced or removed; the final live policy set must be queried from `pg_policies`.
- Function and trigger occurrence counts can include redefinitions and do not establish final function ownership, ACLs, enabled state, or dependency behavior.
- `GRANT` / `REVOKE` counts do not establish effective privileges. Role membership, ownership, default privileges, inherited grants, and platform-managed roles must be considered.
- Index and constraint occurrence counts are not a substitute for comparing final catalog definitions, validity, uniqueness, predicates, or foreign-key coverage.
- The scan is lexical/static. It is not a PostgreSQL parser and may miss dynamically generated DDL, conditional branches, unusual formatting, or objects created outside migration files.
- The scan baseline is the repository `master` snapshot at merge commit `0702804b282933de49fe9bc79fee7da306863533`; repeat it whenever migrations change.

## Remaining verification work

The repository-wide file scan is complete. The remaining work is environment- and runtime-dependent:

- Compare the final migration-derived object inventory with live staging and production catalogs, read-only.
- Capture function owners, language, volatility, SECURITY DEFINER status, configured search_path, EXECUTE ACLs, and dependencies.
- Capture trigger timing/events, enabled state, constraint/deferred status, and affected tables.
- Capture the final policy command, roles, USING/WITH CHECK expressions, and referenced helper functions from `pg_policies`.
- Inspect effective table, sequence, schema, and function privileges, including role membership and ownership.
- Verify the actual Vercel Prisma runtime identity through the same connection factory without logging connection details or secrets.
- Validate representative application write paths against a disposable Supabase project using production-equivalent runtime privileges before proposing any privilege or policy change.

No production or staging mutation is authorized by this inventory.
