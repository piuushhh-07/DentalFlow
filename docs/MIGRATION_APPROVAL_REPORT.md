# DentalFlow migration approval report

**Reviewed repository state:** `01e0204c28417ca4bf73b2e6fda0784cdb698b87`

## Manifest classification

- Repository migration count: 80
- Current repository manifest: `53c97cbbf1db3261aa2a6e3687e260fb3f7c5856c893e128082d5d78e0331698`
- Owner-reviewed staging pin: `6eb2b1e6a9b123fbeb4cb88df57d107b0282c42b96b94889962856414e92b6f6`
- Reviewed migration boundary: through `20261121150000_revoke_remaining_clinic_api_grants`
- Pending migration count after boundary: 27

The manifest was independently recalculated from the 80 current repository
`migration.sql` files by hashing each file's exact bytes, sorting
`migration_name:sha256` entries by migration name, joining them with commas,
and hashing the resulting UTF-8 bytes with SHA-256. The computed value matches
the 64-character manifest in [`MIGRATION_MANIFEST.json`](./MIGRATION_MANIFEST.json).
The prior value in this report was missing the `f` after `53c97cbb`; no
migration SQL or owner-reviewed pin was changed.

The complete machine-readable manifest is in
[`MIGRATION_MANIFEST.json`](./MIGRATION_MANIFEST.json).

## Owner read-only ledger review

Run this query in the staging and production Supabase SQL editors using an
authorized read-only database session:

```sql
SELECT migration_name, checksum, finished_at, rolled_back_at
FROM public."_prisma_migrations"
ORDER BY migration_name;
```

Copy the same query from
`D:\DentalFlow-Private\export-migration-ledger.sql`. Run it once in each
Supabase project using a read-only SQL-editor session. Export/download each
result as CSV, then save it outside Git as:

- `D:\DentalFlow-Private\staging-migration-ledger.csv`
- `D:\DentalFlow-Private\production-migration-ledger.csv`

Convert both CSV exports to the JSON format consumed by the repository checker:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
& "D:\DentalFlow-Private\convert-migration-ledgers.ps1"
```

The helper only converts local CSV files. It does not connect to Supabase,
modify records, apply migrations or read credentials.

Save the staging result as `staging-migration-ledger.json` and the production
result as `production-migration-ledger.json`. Never upload connection
strings, passwords or backup credentials.

From the repository root, classify the exported staging ledger without
connecting to Supabase:

```powershell
Get-Content -Raw 'D:\DentalFlow-Private\staging-migration-ledger.json' |
  node scripts/migration-readiness.mjs --explain-checksums
```

For production, use:

```powershell
Get-Content -Raw 'D:\DentalFlow-Private\production-migration-ledger.json' |
  node scripts/migration-readiness.mjs --explain-checksums
```

### Export classification recorded 21 December 2026

The supplied JSON exports were parsed locally and passed to the existing
read-only checker. Rolled-back rows were preserved in the files and excluded
from applied-migration and checksum classification as the checker specifies.

| Environment | Ledger rows | Rolled back | Applied rows | Exact | Line-ending-only | Known historical | Unexplained | Pending | Checker result |
| ----------- | ----------: | ----------: | -----------: | ----: | ---------------: | ---------------: | ----------: | ------: | -------------- |
| Staging     |          72 |           2 |           70 |    41 |               28 |                1 |           0 |      10 | Blocked        |
| Production  |          54 |           1 |           53 |    52 |                0 |                1 |           0 |      27 | Blocked        |

All line-ending-only results are byte-checksum differences explained by
uniform LF/CRLF conversion. The known historical mismatch in each export is
`20261118170000_patient_lead_conversion`, which the checker recognizes only
as one of its explicitly recorded historical checksums. These classifications
explain the mismatches; they do not make either ledger pass the check or
authorize a pin change. The checker reports 29 staging and 1 production
checksum mismatches, so both results remain blocked. No pending migration was
applied, and no row or pin was edited.

The 28 staging line-ending-only migrations are:

- `20261112000000_clinic_inventory`
- `20261112010000_clinic_expense_management`
- `20261112020000_clinic_working_hours`
- `20261114090000_patient_archive`
- `20261116150000_billing_scheduled_plan_changes`
- `20261116170000_dental_lab_management`
- `20261116190000_inventory_procurement`
- `20261116210000_sterilisation_infection_control`
- `20261116220000_equipment_maintenance`
- `20261117180000_daily_cash_register`
- `20261117183000_vendor_bills_payables`
- `20261117190000_dentist_payouts`
- `20261117193000_staff_attendance_register`
- `20261117200000_staff_leave_management`
- `20261118100000_patient_appointment_cancellation_requests`
- `20261118160000_patient_lead_crm`
- `20261118170500_patient_lead_conversion_fields`
- `20261118180000_patient_lead_activity_timeline`
- `20261118190000_multi_branch_clinic_groups`
- `20261120230000_finance_payment_idempotency_and_rls`
- `20261121120000_secure_clinic_operations_tables`
- `20261121150000_revoke_remaining_clinic_api_grants`
- `20261125100000_index_uncovered_foreign_keys`
- `20261125203000_revoke_billing_data_api_grants`
- `20261129100000_dentist_payout_payment_idempotency`
- `20261130100000_move_insurance_storage_authorizer_private`
- `20261203090000_track_provider_checkout_attempts`
- `20261203130000_card_free_trial_claims`

### Migration rehearsal evidence

The latest `Synthetic database restore` workflow on master completed
successfully on 19 December 2026 at commit
`34ddc77fe5feb3f953c7aea4d4a19c462fcdde5f`
([run 81](https://github.com/piuushhh-07/DentalFlow/actions/runs/50517435542)).
Its successful job ran `scripts/rehearse-database-restore.sh`, which includes
the synthetic populated-migration upgrade, archive restore and fallback
verification. This verifies the scripted synthetic rehearsal at that revision;
it is not evidence of a Supabase backup restore, production Storage recovery,
or achieved hosted RPO/RTO. Docker is unavailable on the current workstation,
so the rehearsal was not repeated locally during this review.

The mismatch is recorded as external evidence requiring owner review. No
historical migration checksum or pinned manifest was modified.

## Pending migrations

1. `20261125100000_index_uncovered_foreign_keys`
2. `20261125203000_revoke_billing_data_api_grants`
3. `20261129100000_dentist_payout_payment_idempotency`
4. `20261130100000_move_insurance_storage_authorizer_private`
5. `20261203090000_track_provider_checkout_attempts`
6. `20261203130000_card_free_trial_claims`
7. `20261207120000_allow_scheduled_trial_reservation`
8. `20261207130000_autopay_trial_consent`
9. `20261207140000_billing_notification_outbox`
10. `20261207220000_billing_notification_scan_checkpoint`
11. `20261209110000_platform_operator_grants`
12. `20261209210000_platform_operator_access_audit`
13. `20261210120000_platform_audit_view_permission`
14. `20261211010000_support_ticket_foundation`
15. `20261211030000_platform_support_queue`
16. `20261211050000_audited_ticket_transitions`
17. `20261211070000_notification_read_receipts`
18. `20261215110000_clinic_access_transition_foundation`
19. `20261215120000_enforce_clinic_access_transitions`
20. `20261215130000_platform_commercial_controls`
21. `20261216180000_platform_coupon_drafts`
22. `20261216233000_platform_coupon_activation_redemption`
23. `20261216234000_audited_support_ticket_replies`
24. `20261216235000_coupon_redemption_audit`
25. `20261216235500_commercial_security_followups`
26. `20261217120000_coupon_redemption_history_guard`
27. `20261218145000_notification_support_reply_receipts`

## Risk classes

- High: billing grants, card-free and AutoPay data, support/audit tables,
  private insurance Storage authorization and clinic access enforcement.
- Medium: notification receipts, coupon tables and platform feature controls.
- Low-to-medium: indexes and foreign-key coverage.

## Required approval

Before applying migrations:

1. Recalculate the manifest at the exact reviewed commit.
2. Compare every migration order and SQL checksum with staging/production ledgers.
3. Obtain a dated backup/PITR and private-object recovery evidence.
4. Rehearse on an isolated populated database.
5. Review locking, rollback and fallback plans.
6. Verify RLS, role privileges and private Storage policies.
7. Obtain explicit owner change approval.

No migration, checksum or ledger was modified.
