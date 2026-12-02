# Prisma Runtime Database Object Inventory

**Baseline:** `master` at merge commit `dd2dbd670a48f764a53a8ffd79ba6b6e33dc7e40` (PR #314).  
**Source:** `prisma/schema.prisma`.  
**Status:** Static schema inventory only; not a grant matrix, tenant-isolation certification, or proof of runtime access.

## Scope and counts

- Prisma models: **67**
- Models with a direct `clinicId` scalar: **62**
- Models without a direct `clinicId` scalar: **5**
- Prisma enums: **53**
- The datasource is PostgreSQL.
- Model-to-table names below use each model's `@@map` value where present; otherwise the Prisma model name is shown.

A direct `clinicId` column is only a schema classification. Models without one may still be tenant-related through parent/child relations, authenticated user ownership, clinic groups, billing/webhook workflows, or global catalogue semantics. Conversely, the presence of `clinicId` does not prove every query is scoped correctly.

## Model and table inventory

| Prisma model                            | PostgreSQL table                            | Direct clinicId |
| --------------------------------------- | ------------------------------------------- | --------------- |
| `PatientDataExportAudit`                | `patient_data_export_audits`                | Yes             |
| `UserProfile`                           | `user_profiles`                             | No              |
| `Clinic`                                | `clinics`                                   | No              |
| `ClinicGroup`                           | `clinic_groups`                             | No              |
| `BillingPlanVersion`                    | `billing_plan_versions`                     | No              |
| `ClinicSubscription`                    | `clinic_subscriptions`                      | Yes             |
| `BillingPayment`                        | `billing_payments`                          | Yes             |
| `BillingWebhookEvent`                   | `billing_webhook_events`                    | No              |
| `ClinicMembership`                      | `clinic_memberships`                        | Yes             |
| `ClinicInvitation`                      | `clinic_invitations`                        | Yes             |
| `PatientLead`                           | `patient_leads`                             | Yes             |
| `PatientLeadActivity`                   | `patient_lead_activities`                   | Yes             |
| `Patient`                               | `patients`                                  | Yes             |
| `TreatmentPlan`                         | `treatment_plans`                           | Yes             |
| `TreatmentCatalogueItem`                | `treatment_catalogue_items`                 | Yes             |
| `TreatmentFinancialEntry`               | `treatment_financial_entries`               | Yes             |
| `TreatmentEstimate`                     | `treatment_estimates`                       | Yes             |
| `TreatmentEstimateLine`                 | `treatment_estimate_lines`                  | Yes             |
| `TreatmentEstimateAudit`                | `treatment_estimate_audits`                 | Yes             |
| `TreatmentVisit`                        | `treatment_visits`                          | Yes             |
| `OdontogramEntry`                       | `odontogram_entries`                        | Yes             |
| `DentalClinicalRecord`                  | `dental_clinical_records`                   | Yes             |
| `DentalClinicalRecordFinding`           | `dental_clinical_record_findings`           | Yes             |
| `DentalClinicalRecordAudit`             | `dental_clinical_record_audits`             | Yes             |
| `PrescriptionMedicineCatalogueItem`     | `prescription_medicine_catalogue_items`     | Yes             |
| `DigitalPrescription`                   | `digital_prescriptions`                     | Yes             |
| `DigitalPrescriptionMedicine`           | `digital_prescription_medicines`            | Yes             |
| `DigitalPrescriptionAudit`              | `digital_prescription_audits`               | Yes             |
| `Appointment`                           | `appointments`                              | Yes             |
| `PatientAppointmentCancellationRequest` | `patient_appointment_cancellation_requests` | Yes             |
| `ClinicDentist`                         | `clinic_dentists`                           | Yes             |
| `ClinicStaffProfile`                    | `clinic_staff_profiles`                     | Yes             |
| `ClinicStaffAttendance`                 | `clinic_staff_attendance`                   | Yes             |
| `ClinicStaffLeaveRequest`               | `clinic_staff_leave_requests`               | Yes             |
| `ClinicPermissionGrant`                 | `clinic_permission_grants`                  | Yes             |
| `ClinicStaffAudit`                      | `clinic_staff_audits`                       | Yes             |
| `TreatmentChair`                        | `treatment_chairs`                          | Yes             |
| `AppointmentRequest`                    | `appointment_requests`                      | Yes             |
| `PreventiveRecall`                      | `preventive_recalls`                        | Yes             |
| `MessageTemplate`                       | `message_templates`                         | Yes             |
| `MessageLog`                            | `message_logs`                              | Yes             |
| `InsuranceProvider`                     | `insurance_providers`                       | Yes             |
| `InsurancePolicy`                       | `insurance_policies`                        | Yes             |
| `InsuranceClaim`                        | `insurance_claims`                          | Yes             |
| `InsurancePreAuthorization`             | `insurance_pre_authorizations`              | Yes             |
| `InsurancePayment`                      | `insurance_payments`                        | Yes             |
| `InsuranceDocument`                     | `insurance_documents`                       | Yes             |
| `InsuranceActivity`                     | `insurance_activities`                      | Yes             |
| `InventoryItem`                         | `inventory_items`                           | Yes             |
| `InventoryTransaction`                  | `inventory_transactions`                    | Yes             |
| `InventorySupplier`                     | `inventory_suppliers`                       | Yes             |
| `InventoryPurchaseOrder`                | `inventory_purchase_orders`                 | Yes             |
| `InventoryPurchaseOrderLine`            | `inventory_purchase_order_lines`            | Yes             |
| `InventoryBatch`                        | `inventory_batches`                         | Yes             |
| `SterilisationCycle`                    | `sterilisation_cycles`                      | Yes             |
| `InstrumentPouch`                       | `instrument_pouches`                        | Yes             |
| `InfectionControlLog`                   | `infection_control_logs`                    | Yes             |
| `ClinicEquipment`                       | `clinic_equipment`                          | Yes             |
| `EquipmentMaintenanceRecord`            | `equipment_maintenance_records`             | Yes             |
| `DentalLabPartner`                      | `dental_lab_partners`                       | Yes             |
| `DentalLabOrder`                        | `dental_lab_orders`                         | Yes             |
| `ClinicExpense`                         | `clinic_expenses`                           | Yes             |
| `CashRegisterClose`                     | `cash_register_closes`                      | Yes             |
| `DentistPayout`                         | `dentist_payouts`                           | Yes             |
| `DentistPayoutPayment`                  | `dentist_payout_payments`                   | Yes             |
| `VendorBill`                            | `vendor_bills`                              | Yes             |
| `VendorBillPayment`                     | `vendor_bill_payments`                      | Yes             |

## Models requiring explicit classification before role/grant design

The following models do not declare a direct `clinicId` scalar and must not be assumed global or tenant-neutral without tracing their relations and runtime callers:

- `UserProfile` → `user_profiles`
- `Clinic` → `clinics`
- `ClinicGroup` → `clinic_groups`
- `BillingPlanVersion` → `billing_plan_versions`
- `BillingWebhookEvent` → `billing_webhook_events`

## Existing query-surface evidence

- `docs/TENANT_RAW_SQL_INVENTORY.md` identifies 15 production source files using Prisma `$queryRaw` and/or `$executeRaw`. It is a preliminary inventory, not an exhaustive SQL/function dependency list.
- `docs/TENANT_ACCESS_SURFACE_CATALOG.md` catalogs 30 Server Action modules / 105 exports and 3 API route files / 5 handlers. It is not a complete Prisma model-to-caller map.
- `docs/TENANT_PAGE_LOADER_INVENTORY.md` separately catalogs clinic-scoped page/export handlers.
- `src/lib/db/prisma-client.ts` constructs PrismaPg over node-postgres Pool from `DATABASE_URL`; it removes Prisma-specific query parameters and uses the configured Supabase CA certificate for TLS verification. The actual deployed runtime identity remains unverified.

## Required follow-up before a least-privilege role is proposed

1. Build a model-to-runtime-caller map covering repositories, Server Actions, route handlers, server components/loaders, cron, webhooks, scripts, and background work.
2. Inspect every migration for PostgreSQL sequences/identity columns, views, materialized views, triggers, functions, extensions, custom schemas, and explicit grants. The Prisma model list alone cannot discover these objects.
3. Classify each model as clinic-owned, user-owned, global/reference, billing/control-plane, webhook/idempotency, or derived/child data. Validate composite foreign keys and tenant consistency.
4. Map required operations (SELECT/INSERT/UPDATE/DELETE, sequence usage, function EXECUTE) per runtime path; separate migration and administrative credentials.
5. Confirm the deployed staging app's actual `DATABASE_URL` role through a read-only diagnostic using the same connection factory as the app. Do not use `DIRECT_URL` as a proxy.
6. Validate the resulting matrix against a disposable Supabase project and two synthetic clinics before proposing any staging change.

## Safety constraints

- No database roles, grants, revokes, RLS policies, migrations, or environment variables were changed for this inventory.
- Do not apply pending billing or insurance migrations as part of inventory work.
- Do not infer effective permissions from model definitions, RLS being enabled, or a privileged migration connection.
- Production changes remain out of scope without a separate review, rollback plan, and explicit approval.

## Prisma enum inventory

`ClinicInvitationStatus`, `ClinicRole`, `DentistWorkingStatus`, `StaffJobTitle`, `StaffAttendanceStatus`, `StaffLeaveRequestStatus`, `ClinicPermission`, `TreatmentType`, `TreatmentPlanStatus`, `TreatmentCatalogStatus`, `PaymentMethod`, `FinancialEntryType`, `TreatmentEstimateStatus`, `TreatmentVisitStatus`, `OdontogramDentition`, `OdontogramEntryType`, `OdontogramFinding`, `OdontogramTreatmentStatus`, `OdontogramSurface`, `ClinicalRecordAuditAction`, `AppointmentStatus`, `AppointmentRequestStatus`, `PatientAppointmentCancellationStatus`, `PatientLeadStatus`, `PatientLeadSource`, `PatientLeadActivityType`, `PreventiveRecallType`, `PreventiveRecallStatus`, `MessageChannel`, `MessageLogStatus`, `InsuranceProviderKind`, `InsuranceClaimType`, `InsuranceClaimStatus`, `InsurancePreAuthorizationStatus`, `InsuranceDocumentType`, `InsuranceDocumentStatus`, `InsuranceDocumentExtractionStatus`, `InsurancePaymentKind`, `InsuranceActivityType`, `BillingInterval`, `BillingSubscriptionStatus`, `BillingPaymentStatus`, `BillingWebhookStatus`, `DentalLabOrderStatus`, `InventoryPurchaseOrderStatus`, `SterilisationCycleResult`, `InstrumentPouchStatus`, `InfectionControlRecordType`, `ClinicEquipmentType`, `ClinicEquipmentStatus`, `EquipmentMaintenanceType`, `VendorBillStatus`, `DentistPayoutStatus`.
