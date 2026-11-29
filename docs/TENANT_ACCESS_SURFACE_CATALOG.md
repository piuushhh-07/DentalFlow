# Tenant Access Surface Catalog

**Baseline:** `master` after PR #232 (2026-11-28)  
**Purpose:** Enumerate the currently visible Server Action modules and API route handlers as the first step of the tenant-isolation audit. This is a static catalog, not an authorization review or tenant-isolation certification. The complementary page/loader discovery inventory is in `docs/TENANT_PAGE_LOADER_INVENTORY.md`.

## Snapshot

The recursive Git tree for the baseline commit returned `truncated: false` and contained:

- **23** feature `actions.ts` modules containing **91** exports.
- **7 additional** feature Server Action modules with **14** exports (the files use names such as `attendance-actions.ts`, `payables-actions.ts`, and `patient-cancellation-actions.ts`, rather than `actions.ts`).
- **30 total** Server Action modules and **105 exported actions**.
- **3** API route files with **5** HTTP handler exports (WhatsApp cron GET/POST, health GET, Razorpay webhook POST).

The expanded count comes from a repository-wide scan for `"use server"` under `src/`, followed by inspection of all 30 matching source files. PR #232 adds `src/features/auth/lib/server-action-inventory.test.ts`, which automatically scans TypeScript files under `src/` and compares discovered Server Action modules against this inventory in CI. This prevents newly added modules from silently escaping the catalog; it does not prove action-level authorization or query scope. The 23-module list below remains the original `actions.ts` catalog; the seven additional modules are listed separately.

The export list below was extracted from the checked-in files. Guard markers were also searched statically, but their presence in a file does not prove that every exported action is guarded correctly. Each export still needs a per-action trace and positive/negative two-clinic test.

## Server Action module catalog

### Scheduling, access, and clinic setup

- `src/features/appointments/actions.ts` — 11 exports: `createScheduleResourceAction`, `renameScheduleResourceAction`, `setScheduleResourceActiveAction`, `createPublicBookingRequestAction`, `updatePublicBookingEnabledAction`, `approveAppointmentRequestAction`, `rejectAppointmentRequestAction`, `createAppointmentAction`, `updateAppointmentAction`, `updateAppointmentStatusAction`, `loadAppointmentOptionsAction`. Static guard markers: `requireClinicMembership`, `requireClinicRole`.
- `src/features/auth/actions.ts` — 5 exports: `signIn`, `signOut`, `inviteClinicStaffAction`, `removeClinicStaffAction`, `revokeClinicInvitationAction`. Static guard marker: `requireClinicRole` (staff administration); authentication actions use Supabase Auth.
- `src/features/onboarding/actions.ts` — 1 export: `createClinic`. Uses `getAuthenticatedUser` and checks existing memberships before onboarding; no `requireClinic*` marker is expected for a user who has not yet joined a clinic.
- `src/features/clinic-settings/actions.ts` — 1 export: `updateClinicProfile`. Static guard marker: `requireClinicRole`.
- `src/features/clinic-groups/actions.ts` — 4 exports: `createClinicGroup`, `addClinicGroupBranch`, `removeClinicGroupBranch`, `dissolveClinicGroup`. Static guard marker: `requireClinicRole`.
- `src/features/team/actions.ts` — 2 exports: `changeClinicMemberRole`, `removeClinicMember`. Static guard marker: `requireClinicRole`.

### Patient, clinical, and treatment workflows

- `src/features/patients/actions.ts` — 7 exports: `createPatient`, `updatePatient`, `deletePatient`, `archivePatient`, `restorePatient`, `requestPatientPortalMagicLink`, `signOutPatientPortal`. Static guard markers: `requireClinicMembership`, `requireClinicRole`; portal actions require separate session/ownership review.
- `src/features/clinical-records/actions.ts` — 1 export: `saveDentalClinicalRecordAction`. Static guard marker: `requireClinicMembership`.
- `src/features/odontogram/actions.ts` — 1 export: `recordOdontogramEntry`. Static guard marker: `requireClinicMembership`.
- `src/features/prescriptions/actions.ts` — 1 export: `createDigitalPrescriptionAction`. Static guard marker: `requireClinicRole`.
- `src/features/treatments/actions.ts` — 9 exports: `createTreatmentPlan`, `updateTreatmentPlan`, `updateTreatmentVisitStatus`, `rescheduleTreatmentVisit`, `cancelTreatmentPlan`, `recordFinancialEntry`, `saveTreatmentCatalogueItem`, `setTreatmentCatalogueStatus`, `updateTreatmentPlanFinancialDetails`. Static guard markers: `requireClinicMembership`, `requireClinicRole`.
- `src/features/estimates/actions.ts` — 2 exports: `createTreatmentEstimateAction`, `transitionTreatmentEstimateAction`. Static guard marker: `requireClinicRole`.
- `src/features/recalls/actions.ts` — 4 exports: `createRecall`, `updateRecall`, `rescheduleRecall`, `updateRecallStatus`. Static guard marker: `requireClinicMembership`.

### Insurance, finance, and business operations

- `src/features/insurance/actions.ts` — 17 exports: `createInsuranceProviderAction`, `updateInsuranceProviderAction`, `archiveInsuranceProviderAction`, `createInsurancePolicyAction`, `createInsuranceClaimAction`, `updateInsuranceClaimDetailsAction`, `updateInsuranceClaimStatusAction`, `scheduleInsuranceFollowUpAction`, `createInsurancePaymentAction`, `createInsurancePreAuthorizationAction`, `updateInsurancePreAuthorizationStatusAction`, `createInsuranceDocumentRequirementAction`, `registerInsuranceDocumentUploadAction`, `authorizeInsuranceDocumentUploadAction`, `completeInsuranceDocumentStorageCleanupAction`, `updateInsuranceDocumentStatusAction`, `getInsuranceDocumentPathAction`. Static guard markers: `requireClinicMembership`, `requireClinicRole`; document path and Storage operations require independent object-level review.
- `src/features/billing/actions.ts` — 3 exports: `startBillingCheckoutAction`, `cancelBillingSubscriptionAction`, `scheduleBillingPlanChangeAction`. Static guard marker: `requireClinicRole`.
- `src/features/finance/actions.ts` — 1 export: `closeCashRegister`. Static guard marker: `requireClinicRole`.
- `src/features/expenses/actions.ts` — 1 export: `createClinicExpense`. Static guard marker: `requireClinicRole`.
- `src/features/inventory/actions.ts` — 2 exports: `createInventoryItem`, `recordInventoryMovement`. Static guard marker: `requireClinicRole`.
- `src/features/leads/actions.ts` — 4 exports: `createPatientLead`, `updatePatientLead`, `convertPatientLeadToPatient`, `addPatientLeadActivity`. Static guard marker: `requireClinicRole`.

### Messaging and clinic support modules

- `src/features/messages/actions.ts` — 3 exports: `saveWhatsAppReminderTemplate`, `updateAutomatedWhatsAppAction`, `recordManuallySentWhatsAppReminder`. Static guard markers: `requireClinicMembership`, `requireClinicRole`.
- `src/features/dental-lab/actions.ts` — 3 exports: `createDentalLabPartner`, `createDentalLabOrder`, `updateDentalLabOrderStatus`. Static guard marker: `requireClinicRole`.
- `src/features/equipment/actions.ts` — 3 exports: `createClinicEquipment`, `recordEquipmentMaintenance`, `updateClinicEquipmentStatus`. Static guard marker: `requireClinicRole`.
- `src/features/sterilisation/actions.ts` — 5 exports: `createSterilisationCycle`, `recordSterilisationCycleResult`, `createInstrumentPouch`, `updateInstrumentPouchStatus`, `createInfectionControlLog`. Static guard marker: `requireClinicRole`.

## Additional Server Action modules

These seven files also declare `"use server"` and are part of the authorization review surface. They were absent from the original `actions.ts`-only catalog:

- `src/features/team/attendance-actions.ts` — 1 export: `saveStaffAttendance`. Owner guard; the target user is separately checked against an active STAFF membership and active staff profile in the selected clinic.
- `src/features/team/staff-leave-actions.ts` — 2 exports: `createStaffLeaveRequest`, `reviewStaffLeaveRequest`. Staff membership for self-service leave submission; OWNER role for review.
- `src/features/clinic-settings/working-hours-actions.ts` — 1 export: `saveClinicWorkingHours`. OWNER role guard.
- `src/features/finance/payables-actions.ts` — 2 exports: `createVendorBill`, `recordVendorBillPayment`. OWNER role guard; payment/bill lookup and transaction predicates require continued clinic-scope review.
- `src/features/finance/dentist-payout-actions.ts` — 2 exports: `createDentistPayout`, `recordDentistPayoutPayment`. OWNER role guard; dentist/payout/payment queries require continued clinic-scope review.
- `src/features/inventory/procurement-actions.ts` — 4 exports: `createInventorySupplier`, `createInventoryPurchaseOrder`, `receiveInventoryPurchaseOrderLine`, `returnInventoryBatchToSupplier`. OWNER role guard; linked supplier, item, order, line, and batch identifiers require continued clinic-scope review.
- `src/features/appointments/patient-cancellation-actions.ts` — 2 exports: `requestPatientAppointmentCancellation`, `reviewPatientAppointmentCancellationRequest`. Patient request uses a verified Supabase user email and matches the enabled patient record plus the appointment; clinic review uses active clinic membership. These two distinct trust models must be tested separately.

## API route catalog

- `src/app/api/cron/whatsapp-reminders/route.ts` — `GET`, `POST`. The handler authenticates a bearer token before validating provider configuration; GET uses `CRON_SECRET`, POST uses `WHATSAPP_CRON_SECRET`. Verify scheduling, secret configuration, tenant ownership revalidation, retry semantics, and that live sends remain disabled in tests.
- `src/app/api/health/route.ts` — `GET`. Public read-only readiness probe using Prisma `SELECT 1`; it reports database readiness only and is not a full dependency-health check.
- `src/app/api/webhooks/razorpay/route.ts` — `POST`. Verifies Razorpay webhook signature and processes an event ID. Review signature/body handling, replay/idempotency, event-to-subscription tenant association, and provider reconciliation. PR #216 hardened streaming body limits and is merged; PR #152 was closed without merge as superseded.

## Action-level review notes

### Patient Server Actions — initial static review (2026-11-29)

Reviewed source files:

- `src/features/patients/actions.ts`
- `src/features/patients/lib/patient-repository.ts`
- `src/features/patients/lib/patient-portal-repository.ts`
- `src/features/auth/lib/server-auth.ts`
- `src/app/portal/auth/callback/route.ts`
- `src/app/portal/page.tsx`

<!-- prettier-ignore -->
| Export | Identity / authorization | Data-scope observation | Review status |
| --- | --- | --- | --- |
| `createPatient` | Form clinic UUID is untrusted; `requireClinicMembership` verifies the signed-in Supabase user has an active membership. | Repository creates with the verified `membership.clinicId`; patient capacity check and insert run in a transaction. | Static trace reviewed; action-boundary forged-clinic test not evidenced. |
| `updatePatient` | Same active-membership check. | Repository reads and updates by both `patientId` and verified `clinicId`; archived rows are excluded. | Static trace reviewed; action-boundary cross-clinic test not evidenced. |
| `deletePatient` | Requires active OWNER membership. | `deleteMany` includes both patient ID and clinic ID, plus linked-history restrictions. | Static trace reviewed; action-boundary cross-clinic/role-denial test not evidenced. |
| `archivePatient` | Requires active OWNER membership. | `updateMany` filters by patient ID, clinic ID, and non-archived state. | Static trace reviewed; action-boundary cross-clinic/role-denial test not evidenced. |
| `restorePatient` | Requires active OWNER membership. | `updateMany` filters by patient ID, clinic ID, and archived state. | Static trace reviewed; action-boundary cross-clinic/role-denial test not evidenced. |
| `requestPatientPortalMagicLink` | Intentionally unauthenticated patient entry point; email is validated and Supabase OTP is requested. | Response text is generic and does not disclose whether an enabled patient record exists. Portal record lookup occurs after verified email sign-in. | Static trust-model trace reviewed; OTP enumeration and abuse-rate controls need explicit tests/review. |
| `signOutPatientPortal` | Uses the current server-side Supabase session; no clinic ID is accepted. | Signs out the current session and redirects to the portal. | Static trace reviewed; unauthenticated/sign-out behavior test not evidenced. |

**Portal data boundary:** after callback code exchange, the portal page requires a verified email. `listPatientPortalRecords` selects only matching normalized email records with `portalAccessEnabled = true`, a non-null enablement timestamp, and `archivedAt = null`. Nested appointment, treatment, prescription, and estimate data is selected through each matching patient relation; recent appointments additionally filter by both clinic ID and patient ID. A verified email may intentionally match enabled records at more than one clinic; this multi-clinic patient experience should be confirmed as a product decision and covered by tests.

**Important limitation:** this is a source-level trace, not an action-boundary security test or hosted two-clinic proof. The existing database integration suite exercises patient repository operations directly, so it does not prove that each Server Action rejects forged clinic IDs or unauthorized roles. Add action-level tests for active membership, revoked membership, wrong-clinic patient IDs, STAFF versus OWNER behavior, portal email enumeration/rate limiting, and multi-clinic email behavior. Do not mark the patient action group fully verified until those tests pass and the guarded hosted integration environment is available.

## Required audit work — not yet completed by this catalog

For **each of the 105 Server Action exports across all 30 modules**:

1. Record the authenticated identity source and how the selected clinic ID is derived.
2. Record the exact guard and allowed role; distinguish authentication-only actions, public actions, and clinic-member actions.
3. Trace every form/query identifier to the final Prisma/SQL/Storage operation. Client-supplied clinic and record IDs are untrusted.
4. Review read, create, update, delete, aggregate, nested relation, and transaction predicates.
5. Add positive same-clinic and negative cross-clinic tests at the action boundary, including forged IDs and revoked/downgraded membership.
6. Record the exact test name and passing CI run; do not infer coverage from a guard import or a neighboring repository test.

For the **3 API routes**:

1. Verify authentication and authorization are appropriate to the route's trust model.
2. Verify clinic ownership is derived from trusted event/database state, not caller-supplied clinic IDs.
3. Test replay, duplicate delivery, timeout, retry, oversized/malformed input, and failure recovery.
4. Confirm provider side effects are mocked or disabled in automated tests.

Then extend the catalog to feature repositories, browser Supabase table/RPC access, Storage operations, and background jobs. Direct Prisma page/loader references have a separate preliminary inventory in `docs/TENANT_PAGE_LOADER_INVENTORY.md`. The existing `docs/TENANT_ISOLATION_AUDIT_INVENTORY.md` remains the canonical exit-criteria document.

## Limitations

This document is a file/export inventory from a static repository snapshot. It does not prove that all runtime entry points are included, that every listed export has the correct guard, that every database query is tenant-scoped, or that hosted Supabase RLS/Storage policies behave as expected. It does not certify tenant isolation. The guarded disposable Supabase suite and production-equivalent role/policy inspection are still required.


### Appointment and public-booking Server Actions — initial static review (2026-11-29)

Reviewed source files:

- `src/features/appointments/actions.ts`
- `src/features/appointments/lib/appointment-repository.ts`
- `src/features/appointments/patient-cancellation-actions.ts`
- `src/features/auth/lib/server-auth.ts`

<!-- prettier-ignore -->
| Export                                        | Identity / authorization                                                                                                      | Data-scope observation                                                                                                                                                                                            | Review status                                                                                                             |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `createScheduleResourceAction`                | OWNER membership; submitted clinic ID is checked by `requireClinicRole`.                                                      | Repository creates dentist/chair with the verified membership clinic ID.                                                                                                                                          | Static trace reviewed; action-boundary forged-clinic and STAFF-denial tests not evidenced.                                |
| `renameScheduleResourceAction`                | OWNER membership.                                                                                                             | Update predicates include resource ID and verified clinic ID.                                                                                                                                                     | Static trace reviewed; cross-clinic ID and role-denial tests not evidenced.                                               |
| `setScheduleResourceActiveAction`             | OWNER membership.                                                                                                             | Update predicates include resource ID and verified clinic ID.                                                                                                                                                     | Static trace reviewed; cross-clinic ID and role-denial tests not evidenced.                                               |
| `createPublicBookingRequestAction`            | Intentionally unauthenticated public entry; validates schema, honeypot, enabled clinic slug, time window, and request limits. | Clinic ID is resolved server-side from public slug; dentist/chair are re-read as active resources for that clinic; request/idempotency/rate-limit predicates include clinic ID and phone.                         | Static trace reviewed; hosted abuse/rate-limit and two-clinic resource tests remain unexecuted.                           |
| `updatePublicBookingEnabledAction`            | OWNER membership.                                                                                                             | Clinic update uses verified membership clinic ID.                                                                                                                                                                 | Static trace reviewed; action-boundary role/forged-clinic tests not evidenced.                                            |
| `approveAppointmentRequestAction`             | Active clinic membership; STAFF and OWNER are currently both admitted by the membership-only guard.                           | Request lookup, dentist/chair validation, patient lookup/create, capacity checks, conflict scan, and appointment creation all use the verified clinic ID.                                                         | Static trace reviewed; verify intended STAFF approval permission and add action-boundary cross-clinic tests.              |
| `rejectAppointmentRequestAction`              | Active clinic membership.                                                                                                     | Conditional request update includes request ID, clinic ID, and PENDING status.                                                                                                                                    | Static trace reviewed; verify intended STAFF rejection permission and add action-boundary tests.                          |
| `createAppointmentAction`                     | Active clinic membership; clinic ID is taken from form only as a requested membership selector.                               | Repository validates patient ID + clinic ID, optional treatment visit/plan + clinic ID, active dentist/chair + clinic ID, and clinic-scoped scheduling conflicts before insert.                                   | Static trace reviewed; action-boundary forged-clinic, wrong-patient, wrong-visit, and wrong-resource tests not evidenced. |
| `updateAppointmentAction`                     | Active clinic membership.                                                                                                     | Existing appointment lookup and update include appointment ID + clinic ID; linked patient/visit/resources and conflict queries are clinic-scoped.                                                                 | Static trace reviewed; action-boundary cross-clinic linked-ID tests not evidenced.                                        |
| `updateAppointmentStatusAction`               | Active clinic membership.                                                                                                     | Existing appointment lookup and conditional update include appointment ID + clinic ID; status transition is checked before update.                                                                                | Static trace reviewed; action-boundary cross-clinic ID and transition tests not evidenced.                                |
| `loadAppointmentOptionsAction`                | Validates requested clinic UUID and requires active membership.                                                               | Patient and treatment-visit lists filter by verified clinic ID; visit query also excludes completed/cancelled visits and cancelled plans.                                                                         | Static trace reviewed; action-boundary forged-clinic test not evidenced.                                                  |
| `requestPatientAppointmentCancellation`       | Patient portal session; requires verified email and enabled, non-archived patient record.                                     | Patient is resolved by normalized email and related appointment; a second appointment lookup requires appointment ID + resolved patient ID + clinic ID. Request stores those same clinic/patient/appointment IDs. | Static trace reviewed; action-level wrong-email, cross-clinic appointment, and duplicate-request tests not evidenced.     |
| `reviewPatientAppointmentCancellationRequest` | Active clinic membership.                                                                                                     | Pending request lookup/update include request ID + verified clinic ID; approved cancellation additionally checks appointment ID + clinic ID + patient ID + eligible status/time.                                  | Static trace reviewed; confirm intended STAFF review permission and add cross-clinic/concurrent-review tests.             |

Repository trace observations:

- Appointment create/update transactions use clinic-scoped advisory lock keys and serializable transactions; scheduling conflict scans filter by clinic ID.
- Patient validation requires patient ID + clinic ID and excludes archived patients. When a treatment visit is supplied, its plan and visit are both constrained to the same clinic and valid statuses.
- Dentist and chair validation requires each resource ID + clinic ID + active state.
- Public booking resolves the tenant from the public slug, then independently validates submitted dentist/chair IDs against that tenant. Public request idempotency and phone rate-limit lookups are clinic-scoped.
- Appointment request approval/rejection are clinic-scoped. Approval creates/reuses a patient only within that clinic and creates the appointment with the same clinic ID.
- Cancellation portal requests derive patient identity from the authenticated verified email rather than a caller-supplied clinic ID; clinic staff review uses the verified membership clinic ID.
- No source-level cross-clinic predicate omission was identified in the reviewed repository paths. This is a static trace only, not proof of database constraints, action-boundary enforcement, or hosted behavior.

Follow-up evidence still required:

1. Add Server Action boundary tests for all 13 exports, including forged clinic IDs, Clinic A record IDs supplied under Clinic B, STAFF/OWNER authorization, and unchanged persisted state after denied writes.
2. Decide/document whether STAFF may approve/reject public booking requests and review patient cancellation requests; current code permits any active member for those three review operations.
3. Run the existing guarded two-clinic disposable Supabase suite and dedicated staging E2E with synthetic users only. PR #222's public-booking resource-ID test is test coverage, not evidence of hosted execution.
4. Keep this group marked as statically reviewed only until the above evidence exists.
