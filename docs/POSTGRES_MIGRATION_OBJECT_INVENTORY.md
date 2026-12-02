# PostgreSQL Migration Object Inventory

**Baseline:** `master` after PR #315 formatting fix.  
**Scope:** Targeted static inspection of migration files that define non-table PostgreSQL objects or Storage authorization.  
**Status:** Partial inventory, not a complete schema dump, effective-privilege report, or security certification.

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
