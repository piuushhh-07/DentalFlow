# Tenant Page and Loader Access Inventory

**Baseline:** `master` on 2026-11-28  
**Purpose:** Record application page loaders and route handlers with direct Prisma references, complementing the Server Action catalog and raw SQL inventory. This is a static discovery inventory, not a tenant-isolation certification.

## Discovery method and scope

GitHub code search for `prisma.` under `src/app` returned 31 paths when requesting up to 100 results. The inspected result set contains:

- **29 clinic-scoped page or export handlers** under `src/app/clinic/[clinicId]/`.
- **2 non-clinic routes:** the public health probe and Supabase Auth callback.

The file summaries below record the clinic guard marker found in the file and direct Prisma model references. Some pages call feature repositories rather than Prisma directly; an empty or short direct-model list does not mean the page performs no database access. Indirect repository calls, nested relation filters, and all query predicates still require source tracing.

## Clinic-scoped page and export inventory

- `clinic/[clinicId]/finance/cashbook/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `treatmentFinancialEntry`, `clinicExpense`, `dentistPayoutPayment`, `vendorBillPayment`, `cashRegisterClose`
- `clinic/[clinicId]/branches/trends/export/route.ts`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`, `clinicGroup`, `treatmentFinancialEntry`, `appointment`
- `clinic/[clinicId]/branches/reports/export/route.ts`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`, `clinicGroup`, `patient`, `appointment`, `treatmentFinancialEntry`
- `clinic/[clinicId]/settings/hours/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`
- `clinic/[clinicId]/lab/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `patient`, `treatmentPlan`, `dentalLabPartner`, `dentalLabOrder`
- `clinic/[clinicId]/settings/profile/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`
- `clinic/[clinicId]/branches/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`, `clinicGroup`
- `clinic/[clinicId]/expenses/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `clinicExpense`
- `clinic/[clinicId]/branches/reports/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`, `clinicGroup`, `patient`, `appointment`, `treatmentFinancialEntry`
- `clinic/[clinicId]/patients/[patientId]/export/route.ts`
  - Guard: `requireClinicRole`
  - Direct models: feature repository calls; no direct Prisma model reference detected
- `clinic/[clinicId]/hr/leave/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `clinicStaffProfile`, `clinicStaffLeaveRequest`
- `clinic/[clinicId]/inventory/procurement/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `inventorySupplier`, `inventoryItem`, `inventoryPurchaseOrder`, `inventoryBatch`, `inventoryTransaction`
- `clinic/[clinicId]/reports/export/route.ts`
  - Guard: `requireClinicMembership`
  - Direct models: feature repository calls; no direct Prisma model reference detected
- `clinic/[clinicId]/leads/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`, `patientLead`
- `clinic/[clinicId]/hr/attendance/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`, `clinicMembership`, `clinicStaffAttendance`
- `clinic/[clinicId]/equipment/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `clinicEquipment`, `equipmentMaintenanceRecord`
- `clinic/[clinicId]/inventory/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `inventoryItem`, `inventoryTransaction`
- `clinic/[clinicId]/branches/trends/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`, `clinicGroup`, `treatmentFinancialEntry`, `appointment`
- `clinic/[clinicId]/sterilisation/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `sterilisationCycle`, `instrumentPouch`, `infectionControlLog`
- `clinic/[clinicId]/hr/attendance/reports/export/route.ts`
  - Guard: `requireClinicRole`
  - Direct models: `clinic`
- `clinic/[clinicId]/inventory/batches/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `inventoryBatch`
- `clinic/[clinicId]/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic` plus feature repository calls
- `clinic/[clinicId]/messages/templates/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic` plus feature repository calls
- `clinic/[clinicId]/reports/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic` plus feature repository calls
- `clinic/[clinicId]/finance/dentist-payouts/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `clinicDentist`, `dentistPayout`
- `clinic/[clinicId]/finance/payables/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic`, `vendorBill`
- `clinic/[clinicId]/finance/reports/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic` plus report repository calls
- `clinic/[clinicId]/billing/patient-ledger/page.tsx`
  - Guard: `requireClinicMembership`
  - Direct models: `clinic` plus feature repository calls
- `clinic/[clinicId]/hr/attendance/reports/page.tsx`
  - Guard: `requireClinicRole`
  - Direct models: `clinic` plus report repository calls

The guard marker is only a starting point. It does not prove that the guard receives the correct route clinic ID, that every downstream query uses the authorized clinic ID, or that linked patient/dentist/chair/branch IDs are checked against that clinic.

## Non-clinic routes

- `src/app/api/health/route.ts` — public GET readiness probe. Executes only Prisma `SELECT 1`; no clinic data is returned.
- `src/app/auth/callback/route.ts` — public Supabase Auth callback. Exchanges/verifies the one-time auth token, requires a confirmed user email, upserts `userProfile` by the authenticated Supabase user ID, and activates pending invitations for that same user ID and normalized email. It has no clinic membership guard because the clinic membership is established from verified invitation records.

## Required follow-up review

For each of the 29 clinic-scoped files:

1. Confirm the route clinic ID is validated and passed to `requireClinicMembership` / `requireClinicRole`; do not trust a separately supplied client clinic ID.
2. Trace all direct Prisma and feature-repository reads, aggregates, exports, and nested relations. Confirm clinic predicates are present on every tenant-owned table and join.
3. For exports, verify both authorization and that only records belonging to the authorized clinic can be serialized.
4. For branch/group pages, verify the caller is permitted to access the group and each branch in the requested group.
5. For attendance, leave, inventory, procurement, payables, and dentist payouts, verify target user/dentist/supplier/item/order IDs belong to the same clinic.
6. Add same-clinic and cross-clinic tests at the page-loader or repository boundary, including forged route IDs and revoked/downgraded membership.
7. Record exact test names and passing CI runs; do not treat a guard marker or static file inventory as a passing tenant test.

Then extend discovery to server components that import feature repositories without a direct `prisma.` token, API handlers that use repositories, middleware, server-only utility loaders, and all background-job entry points. Re-run the search after new features are added.

## Limitations

This inventory is based on a static GitHub code-search result and inspection of the 31 returned files on the stated baseline. It does not include every feature repository call, every server component, every API path, or every database query. It is not a tenant-isolation certification. The canonical exit criteria remain in `docs/TENANT_ISOLATION_AUDIT_INVENTORY.md`.
