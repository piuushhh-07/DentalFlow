# DentalFlow migration approval report

**Reviewed repository state:** `3d9d96df`

## Manifest classification

- Repository migration count: 80
- Current repository manifest: `53c97cbb1db3261aa2a6e3687e260fb3f7c5856c893e128082d5d78e0331698`
- Owner-reviewed staging pin: `6eb2b1e6a9b123fbeb4cb88df57d107b0282c42b96b94889962856414e92b6f6`
- Reviewed migration boundary: through `20261121150000_revoke_remaining_clinic_api_grants`
- Pending migration count after boundary: 27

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
