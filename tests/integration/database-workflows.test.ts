import { exerciseThreeClinics } from "./three-clinics";
import { exerciseAutoPayLifecycle } from "./autopay-lifecycle";
import { exerciseDiscountedPaymentRecovery } from "./discounted-payment-recovery";
import { exercisePatientDirectoryLoad } from "./patient-directory-load";
import { activatePendingClinicInvitations } from "@/features/auth/lib/invitation-repository";
import {
  markNotificationReceipts,
  readNotificationReceipts,
} from "@/features/notifications/lib/notification-receipts";
import { readNotificationCentre } from "@/features/notifications/lib/notification-centre";
import { transitionSupportTicket } from "@/features/platform-admin/lib/support-transition";
import {
  ClinicAccessSuspendedError,
  readClinicAccessState,
} from "@/features/clinic-access/lib/access-state";
import {
  readSupportQueue,
  supportQueueFilters,
} from "@/features/platform-admin/lib/support-queue";
import {
  createSupportTicket,
  listOwnSupportTickets,
} from "@/features/support/lib/ticket-repository";
import { exerciseBillingDelivery } from "./billing-delivery";
import { exerciseBillingQueue } from "./billing-queue";
import { exerciseBillingNotificationLifecycle } from "./billing-notification-lifecycle";
import { exerciseBillingScanCheckpoint } from "./billing-scan-checkpoint";
import { rehearsePrivateDocumentRestore } from "./private-document-restore";
import { exerciseCardFreeTrial } from "./card-free-trial";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";

import {
  InsuranceClaimStatus,
  InsuranceClaimType,
  InsuranceDocumentType,
  InsurancePreAuthorizationStatus,
  AppointmentStatus,
  BillingInterval,
  BillingPaymentStatus,
  BillingSubscriptionStatus,
  ClinicRole,
  Prisma,
  PaymentMethod,
  OdontogramDentition,
  OdontogramEntryType,
  OdontogramFinding,
  OdontogramSurface,
  OdontogramTreatmentStatus,
  PreventiveRecallStatus,
  PreventiveRecallType,
  TreatmentEstimateStatus,
  TreatmentPlanStatus,
  TreatmentType,
  TreatmentVisitStatus,
  VendorBillStatus,
} from "@prisma/client";
import type { SupabaseClient } from "@supabase/supabase-js";

import { createPrismaClient } from "@/lib/db/prisma-client";
import { readAuditHistory } from "@/features/platform-admin/lib/audit-history";
import { recordPlatformAccess } from "@/features/platform-admin/lib/access-audit";
import { hasPlatformPermission } from "@/features/platform-admin/lib/platform-permissions";
import { readPlatformOverview } from "@/features/platform-admin/lib/overview-repository";
import { readRecordedReceipts } from "@/features/platform-admin/lib/recorded-receipts";
import { readBillingReconciliation } from "@/features/platform-admin/lib/billing-reconciliation";
import { readRecurringEstimates } from "@/features/platform-admin/lib/recurring-estimates";
import {
  clinicDirectoryFilters,
  readClinicDirectory,
} from "@/features/platform-admin/lib/clinic-directory";

import {
  AppointmentConflictError,
  AppointmentPatientNotFoundError,
  AppointmentResourceNotFoundError,
  AppointmentVisitAlreadyScheduledError,
  createPublicAppointmentRequest,
  AppointmentVisitNotFoundError,
  createClinicAppointment,
  countClinicAppointments,
  getPublicBookingClinic,
  listClinicAppointments,
  updateClinicAppointment,
  updateClinicAppointmentStatus,
} from "@/features/appointments/lib/appointment-repository";
import { createAppointmentSchema } from "@/features/appointments/lib/appointment-validation";
import { createAuthorizedCancellation } from "@/features/appointments/lib/patient-cancellation";
import {
  createClinicPatient,
  deleteClinicPatient,
  getClinicPatient,
  updateClinicPatient,
} from "@/features/patients/lib/patient-repository";
import {
  createPatientOdontogramEntry,
  OdontogramCorrectionNotFoundError,
  OdontogramPatientNotFoundError,
} from "@/features/odontogram/lib/odontogram-repository";
import { odontogramEntrySchema } from "@/features/odontogram/lib/odontogram-validation";
import {
  createDentalClinicalRecord,
  DentalClinicalRecordPatientNotFoundError,
} from "@/features/clinical-records/lib/clinical-record-repository";
import { dentalClinicalRecordInputSchema } from "@/features/clinical-records/lib/clinical-record-validation";
import {
  authorizeClinicMembership,
  ClinicAccessDeniedError,
  authorizeClinicRole,
  ClinicRoleDeniedError,
} from "@/features/auth/lib/authorization";
import { patientInputSchema } from "@/features/patients/lib/patient-validation";
import { listPatientPortalRecords } from "@/features/patients/lib/patient-portal-repository";
import {
  createClinicTreatmentPlan,
  getClinicTreatmentPlan,
  TreatmentPatientNotFoundError,
  TreatmentVisitTransitionError,
  updateClinicTreatmentVisitStatus,
} from "@/features/treatments/lib/treatment-repository";
import { createTreatmentPlanSchema } from "@/features/treatments/lib/treatment-validation";
import {
  createClinicRecall,
  getClinicRecall,
  RecallPatientNotFoundError,
  updateClinicRecallStatus,
} from "@/features/recalls/lib/recall-repository";
import { getClinicToday } from "@/features/follow-ups/lib/follow-up-validation";
import { isDuplicateActiveRecall } from "@/features/recalls/lib/recall-validation";
import {
  getFollowUpSummary,
  listFollowUpQueue,
} from "@/features/follow-ups/lib/follow-up-repository";
import { WhatsAppConsentRequiredError } from "@/features/messages/lib/whatsapp";
import {
  recordManualWhatsAppReminder,
  ReminderIdempotencyConflictError,
  ReminderRecordNotFoundError,
} from "@/features/messages/lib/message-repository";
import {
  createInsuranceClaim,
  createInsuranceDocumentRequirement,
  createInsurancePolicy,
  createInsurancePayment,
  createInsurancePreAuthorization,
  createInsuranceProvider,
  authorizeInsuranceDocumentUpload,
  completeInsuranceDocumentStorageCleanup,
  getInsuranceClaim,
  getInsuranceDashboard,
  InsuranceRecordNotFoundError,
  InsuranceValidationError,
  registerInsuranceDocumentUpload,
  updateInsuranceClaimStatus,
  updateInsuranceDocumentStatus,
  updateInsurancePreAuthorizationStatus,
} from "@/features/insurance/lib/insurance-repository";
import {
  claimInputSchema,
  policyInputSchema,
  providerInputSchema,
} from "@/features/insurance/lib/insurance-validation";
import {
  createTreatmentPlanFinancialEntry,
  getClinicTreatmentFinanceSummary,
  getTreatmentPaymentReceipt,
  listClinicTreatmentCatalogue,
  saveClinicTreatmentCatalogueItem,
  updateTreatmentPlanFinance,
} from "@/features/treatments/lib/treatment-finance";
import {
  treatmentCatalogueItemSchema,
  treatmentFinancialEntrySchema,
  treatmentPlanFinanceSchema,
} from "@/features/treatments/lib/treatment-finance-validation";
import { getClinicReceivablesAging } from "@/features/finance/lib/financial-report-repository";
import {
  getClinicExpenseReportSummary,
  getClinicReportMetrics,
} from "@/features/reports/lib/report-repository";
import { getClinicReportDateRange } from "@/features/reports/lib/report-validation";
import { createSupabaseTestClient } from "./test-supabase-client";
import {
  getClinicBillingPortalData,
  cancelClinicSubscriptionAtPeriodEnd,
  scheduleClinicPlanChange,
  BillingCheckoutConflictError,
  BillingPlanChangeAlreadyScheduledError,
  BillingPlanChangeUnavailableError,
} from "@/features/billing/lib/billing-repository";
import { processRazorpayWebhook } from "@/features/billing/lib/razorpay-webhook";
import { canUsePaidEntitlements } from "@/features/billing/lib/billing-validation";
import {
  TRIAL_AUTHORIZATION_WINDOW,
  TRIAL_DURATION,
} from "@/features/billing/lib/trial-window";
import {
  assertFeatureEnabled,
  BillingAccessRestrictedError,
  BillingLimitReachedError,
} from "@/features/billing/lib/billing-entitlements";
import {
  createDigitalPrescription,
  listClinicPrescriptionMedicineCatalogue,
  listPatientPrescriptions,
  PrescriptionAlreadyAmendedError,
  PrescriptionPatientNotFoundError,
  PrescriptionVisitNotFoundError,
} from "@/features/prescriptions/lib/prescription-repository";
import { createPrescriptionSchema } from "@/features/prescriptions/lib/prescription-validation";
import {
  TreatmentEstimateActorNotAuthorizedError,
  createTreatmentEstimate,
  getClinicTreatmentEstimate,
  listPatientTreatmentEstimates,
  TreatmentEstimateProcedureError,
  TreatmentEstimateSourceNotFoundError,
  TreatmentEstimateTransitionError,
  transitionTreatmentEstimate,
} from "@/features/estimates/lib/estimate-repository";
import { createTreatmentEstimateSchema } from "@/features/estimates/lib/estimate-validation";

if (
  process.env.DENTALFLOW_INTEGRATION_RUNNER !==
  "verified-disposable-supabase-target"
) {
  throw new Error(
    "Run database integration tests only through `npm run test:integration`.",
  );
}

const prisma = createPrismaClient();
const freshReader = createPrismaClient();
const marker = `DentalFlow integration ${randomUUID()}`;
const uploadedStoragePaths: string[] = [];
const uploadedStoragePathsB: string[] = [];
const fixturePlanVersionIds = new Map<string, string>();
let userAId: string;
let userBId: string;
let clinicAId: string;
let clinicBId: string;
let supabaseA: SupabaseClient;
let supabaseB: SupabaseClient;
let supabaseAnonymous: SupabaseClient;

async function createEntitledFixtureSubscription(
  clinicId: string,
  planVersionId: string,
) {
  await prisma.clinicSubscription.create({
    data: {
      clinicId,
      planVersionId,
      status: BillingSubscriptionStatus.ACTIVE,
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });
}

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing integration-test setting ${name}.`);
  return value;
}

function assertSupabaseReadIsolated(
  error: { code: string } | null,
  data: unknown[] | null,
  message: string,
): void {
  if (error) {
    assert.equal(
      error.code,
      "42501",
      `${message} must be denied by privileges.`,
    );
    return;
  }
  assert.deepEqual(data, [], message);
}

function syntheticPhone(): string {
  return `+919${randomInt(100_000_000, 999_999_999)}`;
}

function subscriptionWebhookBody(
  eventType: string,
  providerSubscriptionId: string,
  status: string,
  createdAt: Date,
  payment?: {
    id: string;
    status: string;
    errorCode?: string;
    amount?: number;
    currency?: string;
    invoiceId?: string | null;
  },
  notesClinicId?: string,
  providerPlanId?: string,
): string {
  return JSON.stringify({
    entity: "event",
    event: eventType,
    created_at: Math.floor(createdAt.getTime() / 1000),
    payload: {
      subscription: {
        entity: {
          id: providerSubscriptionId,
          plan_id: providerPlanId,
          status,
          customer_id: `cust_${randomUUID().replaceAll("-", "")}`,
          current_start: Math.floor(createdAt.getTime() / 1000),
          current_end: Math.floor(createdAt.getTime() / 1000) + 2_592_000,
          notes: notesClinicId ? { clinic_id: notesClinicId } : {},
        },
      },
      ...(payment
        ? {
            payment: {
              entity: {
                id: payment.id,
                status: payment.status,
                amount: payment.amount ?? 50000,
                currency: payment.currency ?? "INR",
                error_code: payment.errorCode ?? null,
                invoice_id:
                  payment.invoiceId === undefined
                    ? payment.id.replace(/^pay_/, "inv_")
                    : payment.invoiceId,
                created_at: Math.floor(createdAt.getTime() / 1000),
              },
            },
          }
        : {}),
    },
  });
}

function safePrismaErrorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^P\d{4}$/.test(error.code)
  ) {
    return error.code;
  }
  return undefined;
}

async function signInTestUser(
  supabase: SupabaseClient,
  email: string,
  password: string,
): Promise<string> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error || !data.user) {
    throw new Error(
      "A synthetic Supabase Auth test account could not sign in.",
    );
  }
  return data.user.id;
}

async function createClinicFixture(userId: string, name: string) {
  await prisma.userProfile.upsert({
    where: { id: userId },
    update: { displayName: name },
    create: { id: userId, displayName: name },
  });
  const clinic = await prisma.clinic.create({
    data: {
      name,
      publicBookingSlug: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUUID().slice(0, 8)}`,
      timeZone: "Asia/Kolkata",
      memberships: {
        create: { userId, role: "OWNER" },
      },
    },
    select: { id: true },
  });
  const planVersion = await prisma.billingPlanVersion.create({
    data: {
      code: `integration-fixture-${randomUUID()}`,
      version: 1,
      displayName: `${name} integration fixture`,
      amountMinor: 1,
      interval: BillingInterval.MONTH,
      totalBillingCycles: 12,
      entitlements: {
        features: {
          fullInsuranceClaims: true,
          inventoryManagement: true,
          dentalLabManagement: true,
          expenseManagement: true,
          advancedPermissions: true,
          publicBooking: true,
          advancedReports: true,
          sterilisationTracking: true,
          equipmentManagement: true,
          multiBranchManagement: true,
          consolidatedFinance: true,
          interBranchTransfers: true,
        },
      },
    },
    select: { id: true },
  });
  fixturePlanVersionIds.set(clinic.id, planVersion.id);
  await createEntitledFixtureSubscription(clinic.id, planVersion.id);
  return clinic.id;
}

async function uploadAndVerifyInsuranceDocument(
  claimId: string,
  documentId: string,
): Promise<string> {
  const storagePath = `${clinicAId}/${claimId}/${documentId}/${randomUUID()}.pdf`;
  uploadedStoragePaths.push(storagePath);
  await authorizeInsuranceDocumentUpload(
    clinicAId,
    claimId,
    documentId,
    storagePath,
  );
  await uploadInsuranceStorageObject(supabaseA, storagePath);
  await registerInsuranceDocumentUpload(
    clinicAId,
    userAId,
    claimId,
    documentId,
    storagePath,
  );
  await updateInsuranceDocumentStatus(clinicAId, userAId, claimId, documentId, {
    status: "VERIFIED",
    rejectionReason: null,
  });

  const ownClinicRead = await supabaseA.storage
    .from("dentalflow-insurance-private")
    .download(storagePath);
  assert.equal(
    ownClinicRead.error,
    null,
    "The owning clinic member must be able to download its registered insurance document.",
  );
  assert.ok(
    ownClinicRead.data,
    "The owning clinic download must return the stored document.",
  );

  const crossClinicRead = await supabaseB.storage
    .from("dentalflow-insurance-private")
    .download(storagePath);
  assert.ok(
    crossClinicRead.error || !crossClinicRead.data,
    "A different clinic's authenticated member must not download the document.",
  );

  const crossClinicDelete = await supabaseB.storage
    .from("dentalflow-insurance-private")
    .remove([storagePath]);
  assert.ok(
    crossClinicDelete.error || !crossClinicDelete.data?.length,
    "A different clinic's authenticated member must not delete the document.",
  );
  const readAfterCrossClinicDelete = await supabaseA.storage
    .from("dentalflow-insurance-private")
    .download(storagePath);
  assert.equal(
    readAfterCrossClinicDelete.error,
    null,
    "A denied cross-clinic delete must leave the owning clinic's document intact.",
  );
  assert.ok(readAfterCrossClinicDelete.data);

  const malformedPath = `${clinicAId}/not-a-claim/not-a-document/${randomUUID()}.pdf`;
  const malformedUpload = await supabaseA.storage
    .from("dentalflow-insurance-private")
    .upload(
      malformedPath,
      new Blob(["invalid path fixture"], { type: "application/pdf" }),
      { contentType: "application/pdf", upsert: false },
    );
  assert.ok(
    malformedUpload.error,
    "Malformed object paths must be rejected by the Storage policy.",
  );

  const unknownDocumentPath = `${clinicAId}/${claimId}/${randomUUID()}/${randomUUID()}.pdf`;
  const unknownDocumentUpload = await supabaseA.storage
    .from("dentalflow-insurance-private")
    .upload(
      unknownDocumentPath,
      new Blob(["unknown document fixture"], { type: "application/pdf" }),
      { contentType: "application/pdf", upsert: false },
    );
  assert.ok(
    unknownDocumentUpload.error,
    "Objects without a registered insurance document must be rejected.",
  );

  const anonymousUpload = await supabaseAnonymous.storage
    .from("dentalflow-insurance-private")
    .upload(
      storagePath + ".anonymous",
      new Blob(["anonymous fixture"], { type: "application/pdf" }),
      { contentType: "application/pdf", upsert: false },
    );
  assert.ok(
    anonymousUpload.error,
    "Anonymous clients must not upload private insurance objects.",
  );

  const anonymousDownload = await supabaseAnonymous.storage
    .from("dentalflow-insurance-private")
    .download(storagePath);
  assert.ok(
    anonymousDownload.error || !anonymousDownload.data,
    "Anonymous clients must not download private insurance objects.",
  );

  return storagePath;
}

async function uploadInsuranceStorageObject(
  client: SupabaseClient,
  storagePath: string,
): Promise<void> {
  const { error: uploadError } = await client.storage
    .from("dentalflow-insurance-private")
    .upload(
      storagePath,
      new Blob(["%PDF-1.4\n% synthetic test fixture\n%%EOF"], {
        type: "application/pdf",
      }),
      { contentType: "application/pdf", upsert: false },
    );
  assert.equal(
    uploadError,
    null,
    "Synthetic file upload must pass the clinic Storage policy.",
  );
}

before(async () => {
  const supabaseUrl = env("DENTALFLOW_TEST_SUPABASE_URL");
  const anonKey = env("DENTALFLOW_TEST_SUPABASE_ANON_KEY");
  const clientOptions = {
    auth: { autoRefreshToken: false, persistSession: false },
  };
  supabaseA = createSupabaseTestClient(supabaseUrl, anonKey, clientOptions);
  supabaseB = createSupabaseTestClient(supabaseUrl, anonKey, clientOptions);
  supabaseAnonymous = createSupabaseTestClient(
    supabaseUrl,
    anonKey,
    clientOptions,
  );
  [userAId, userBId] = await Promise.all([
    signInTestUser(
      supabaseA,
      env("DENTALFLOW_TEST_USER_A_EMAIL"),
      env("DENTALFLOW_TEST_USER_A_PASSWORD"),
    ),
    signInTestUser(
      supabaseB,
      env("DENTALFLOW_TEST_USER_B_EMAIL"),
      env("DENTALFLOW_TEST_USER_B_PASSWORD"),
    ),
  ]);
  assert.notEqual(
    userAId,
    userBId,
    "The two synthetic Auth users must differ.",
  );
  clinicAId = await createClinicFixture(userAId, `${marker} A`);
  clinicBId = await createClinicFixture(userBId, `${marker} B`);
});

after(async () => {
  const cleanupErrors: string[] = [];
  if (uploadedStoragePaths.length > 0 && supabaseA) {
    const { error } = await supabaseA.storage
      .from("dentalflow-insurance-private")
      .remove(uploadedStoragePaths);
    if (error)
      cleanupErrors.push("Could not remove the synthetic private test file.");
  }
  if (uploadedStoragePathsB.length > 0 && supabaseB) {
    const { error } = await supabaseB.storage
      .from("dentalflow-insurance-private")
      .remove(uploadedStoragePathsB);
    if (error)
      cleanupErrors.push(
        "Could not remove the clinic B synthetic private test file.",
      );
  }
  await freshReader.$disconnect();
  await prisma.$disconnect();
  if (cleanupErrors.length > 0) {
    throw new Error(cleanupErrors.join(" "));
  }
});

test("existing clinic workflows persist and enforce tenant boundaries", async (t) => {
  await t.test(
    "bounded concurrent patient directory reads remain complete and isolated",
    async () => {
      await exercisePatientDirectoryLoad(clinicAId, clinicBId);
    },
  );
  await t.test(
    "platform directory returns only bounded clinic registration fields",
    async () => {
      const clinic = await freshReader.clinic.findUniqueOrThrow({
        where: { id: clinicAId },
        select: { name: true },
      });
      const result = await readClinicDirectory(
        freshReader,
        clinicDirectoryFilters({ q: clinic.name }),
      );
      assert.ok(result.rows.length <= 25);
      const row = result.rows.find((entry) => entry.id === clinicAId);
      assert.ok(row);
      assert.deepEqual(Object.keys(row).sort(), [
        "accessChangedAt",
        "accessVersion",
        "createdAt",
        "featureFlags",
        "id",
        "name",
        "status",
        "suspended",
      ]);
      assert.deepEqual(row.featureFlags, {
        CLINIC_SETUP_GUIDANCE: {
          enabled: false,
          expiresAt: null,
          version: 0,
        },
        PLATFORM_CAMPAIGNS: {
          enabled: false,
          expiresAt: null,
          version: 0,
        },
      });
      const filtered = await readClinicDirectory(
        freshReader,
        clinicDirectoryFilters({ q: clinic.name, status: "NO_SUBSCRIPTION" }),
      );
      assert.ok(!filtered.rows.some((entry) => entry.id === clinicAId));
      const literal = await readClinicDirectory(
        freshReader,
        clinicDirectoryFilters({ q: "' OR 1=1 --" }),
      );
      assert.equal(literal.rows.length, 0);
    },
  );
  await t.test(
    "entitlement checks use the same latest subscription ordering as auth",
    async () => {
      const rollback = new Error("Rollback subscription ordering fixture.");
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          const active = await tx.clinicSubscription.findFirstOrThrow({
            where: { clinicId: clinicAId, status: "ACTIVE" },
          });
          await assertFeatureEnabled(tx, clinicAId, "publicBooking");
          const terminal = await tx.clinicSubscription.create({
            data: {
              id: "ffffffff-ffff-4fff-bfff-ffffffffffff",
              clinicId: clinicAId,
              planVersionId: active.planVersionId,
              status: "CANCELLED",
              createdAt: active.createdAt,
            },
          });
          const latest = await tx.clinicSubscription.findFirstOrThrow({
            where: { clinicId: clinicAId },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          });
          assert.equal(latest.id, terminal.id);
          await assert.rejects(
            assertFeatureEnabled(tx, clinicAId, "publicBooking"),
            BillingAccessRestrictedError,
          );
          await assertFeatureEnabled(tx, clinicBId, "publicBooking");
          await tx.clinicSubscription.delete({ where: { id: terminal.id } });
          await assertFeatureEnabled(tx, clinicAId, "publicBooking");
          throw rollback;
        }),
        (error) => error === rollback,
      );
    },
  );
  await t.test(
    "recurring estimates require current matching payment",
    async () => {
      const now = new Date();
      const start = new Date(now.getTime() - 60_000);
      const end = new Date(now.getTime() + 60_000);
      const rollback = new Error("Rollback recurring estimate fixture.");
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          const baseline = await readRecurringEstimates(tx, now);
          const subscription = await tx.clinicSubscription.findFirstOrThrow({
            where: { clinicId: clinicAId },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          });
          const max = await tx.billingPlanVersion.aggregate({
            where: { code: "STARTER_MONTHLY" },
            _max: { version: true },
          });
          const plan = await tx.billingPlanVersion.create({
            data: {
              code: "STARTER_MONTHLY",
              version: (max._max.version ?? 0) + 1,
              displayName: "Synthetic recurring estimate",
              currency: "INR",
              amountMinor: 49900,
              interval: BillingInterval.MONTH,
              intervalCount: 1,
              totalBillingCycles: 12,
              entitlements: {},
            },
          });
          await tx.clinicSubscription.update({
            where: { id: subscription.id },
            data: {
              planVersionId: plan.id,
              status: BillingSubscriptionStatus.ACTIVE,
              providerSubscriptionId: "sub_" + randomUUID(),
              currentPeriodStart: start,
              currentPeriodEnd: end,
              cancelAtPeriodEnd: false,
              cancelledAt: null,
            },
          });
          const unpaid = await readRecurringEstimates(tx, now);
          assert.equal(unpaid.annualMinor, baseline.annualMinor);
          const paymentData = {
            clinicId: clinicAId,
            subscriptionId: subscription.id,
            currency: "INR",
            status: BillingPaymentStatus.SUCCEEDED,
          };
          await tx.billingPayment.create({
            data: {
              ...paymentData,
              providerPaymentId: "pay_" + randomUUID(),
              amountMinor: 44910,
              paidAt: start,
            },
          });
          assert.equal(
            (await readRecurringEstimates(tx, now)).annualMinor,
            baseline.annualMinor,
          );
          const coupon = await tx.platformCoupon.create({
            data: {
              code: "RUNRATE-" + randomUUID().slice(0, 8).toUpperCase(),
              version: 1,
              actorUserId: randomUUID(),
              planCodes: ["STARTER_MONTHLY"],
              percent: 10,
              startsAt: new Date(now.getTime() - 86_400_000),
              endsAt: new Date(now.getTime() + 86_400_000),
              maxRedemptions: 10,
              firstSubscriptionOnly: false,
              state: "ACTIVE",
              providerOfferId: "offer_RunRateFixture",
            },
          });
          const redeemed = await tx.platformCouponRedemption.create({
            data: {
              couponCode: coupon.code,
              couponVersion: coupon.version,
              clinicId: clinicAId,
              ownerUserId: userAId,
              subscriptionId: subscription.id,
              redemptionKey: "a".repeat(64),
              planCode: "STARTER_MONTHLY",
              percent: coupon.percent,
              startsAt: coupon.startsAt,
              endsAt: coupon.endsAt,
              originalMinor: 49900,
              discountMinor: 4990,
              expectedMinor: 44910,
              providerOfferId: coupon.providerOfferId,
              termHash: "b".repeat(64),
              status: "RESERVED",
            },
          });
          assert.equal(
            (await readRecurringEstimates(tx, now)).annualMinor,
            baseline.annualMinor,
          );
          await tx.platformCouponRedemption.update({
            where: { id: redeemed.id },
            data: { status: "REDEEMED", redeemedAt: start },
          });
          const discounted = await readRecurringEstimates(tx, now);
          assert.equal(
            discounted.annualMinor - baseline.annualMinor,
            BigInt(598800),
          );
          const nextPeriodStart = new Date(now.getTime() - 30_000);
          await tx.clinicSubscription.update({
            where: { id: subscription.id },
            data: { currentPeriodStart: nextPeriodStart },
          });
          await tx.billingPayment.create({
            data: {
              ...paymentData,
              providerPaymentId: "pay_" + randomUUID(),
              amountMinor: 44910,
              paidAt: nextPeriodStart,
            },
          });
          assert.equal(
            (await readRecurringEstimates(tx, now)).annualMinor,
            baseline.annualMinor,
          );
          await tx.billingPayment.create({
            data: {
              ...paymentData,
              providerPaymentId: "pay_" + randomUUID(),
              amountMinor: 49900,
              paidAt: nextPeriodStart,
            },
          });
          const paid = await readRecurringEstimates(tx, now);
          assert.equal(paid.annualMinor - baseline.annualMinor, BigInt(598800));
          await tx.clinicSubscription.update({
            where: { id: subscription.id },
            data: { cancelAtPeriodEnd: true },
          });
          const cancelled = await readRecurringEstimates(tx, now);
          assert.equal(cancelled.annualMinor, baseline.annualMinor);
          assert.equal(
            cancelled.scheduledCount - baseline.scheduledCount,
            BigInt(1),
          );
          assert.equal(
            cancelled.scheduledAnnualMinor - baseline.scheduledAnnualMinor,
            BigInt(598800),
          );
          await tx.clinicSubscription.update({
            where: { id: subscription.id },
            data: { status: BillingSubscriptionStatus.CANCEL_AT_PERIOD_END },
          });
          assert.deepEqual(await readRecurringEstimates(tx, now), cancelled);
          throw rollback;
        }),
        (error) => error === rollback,
      );
    },
  );
  await t.test(
    "billing reconciliation matches across reporting boundaries and rejects noncaptures",
    async () => {
      const asOf = new Date();
      const boundary = asOf.getTime() - 30 * 86_400_000;
      const beforeWindow = new Date(boundary - 1000);
      const insideWindow = new Date(boundary + 1000);
      const rollback = new Error("Rollback reconciliation fixture.");
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          const subscription = await tx.clinicSubscription.findFirstOrThrow({
            where: { clinicId: clinicAId },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          });
          const providerId = "sub_" + randomUUID().replaceAll("-", "");
          await tx.clinicSubscription.update({
            where: { id: subscription.id },
            data: { providerSubscriptionId: providerId },
          });
          const baseline = await readBillingReconciliation(tx, asOf);

          for (const [paidAt, eventAt, status] of [
            [insideWindow, beforeWindow, "captured"],
            [beforeWindow, insideWindow, "captured"],
            [insideWindow, insideWindow, "authorized"],
          ] as const) {
            const paymentId = "pay_" + randomUUID().replaceAll("-", "");
            const invoiceId = "inv_" + randomUUID().replaceAll("-", "");
            await tx.billingPayment.create({
              data: {
                clinicId: clinicAId,
                subscriptionId: subscription.id,
                providerPaymentId: paymentId,
                providerInvoiceId: invoiceId,
                amountMinor: 49900,
                currency: "INR",
                status: BillingPaymentStatus.SUCCEEDED,
                paidAt,
              },
            });
            await tx.billingWebhookEvent.create({
              data: {
                providerEventId: "evt_" + randomUUID().replaceAll("-", ""),
                eventType: "subscription.charged",
                eventCreatedAt: eventAt,
                processedAt: eventAt,
                receivedAt: eventAt,
                status: "PROCESSED",
                payload: {
                  eventType: "subscription.charged",
                  subscription: { id: providerId },
                  payment: {
                    id: paymentId,
                    invoiceId,
                    amount: 49900,
                    currency: "INR",
                    status,
                  },
                },
              },
            });
          }

          const report = await readBillingReconciliation(tx, asOf);
          assert.equal(
            report.succeededPayments - baseline.succeededPayments,
            2,
          );
          assert.equal(report.matchedPayments - baseline.matchedPayments, 1);
          assert.equal(
            report.paymentsWithoutEvent,
            baseline.paymentsWithoutEvent,
          );
          assert.equal(
            report.paymentMismatches - baseline.paymentMismatches,
            1,
          );
          assert.equal(
            report.processedChargeEvents - baseline.processedChargeEvents,
            2,
          );
          assert.equal(
            report.chargeEventsWithoutPayment -
              baseline.chargeEventsWithoutPayment,
            1,
          );
          throw rollback;
        }),
        (error) => error === rollback,
      );
    },
  );
  await t.test(
    "registration counts use adjacent complete IST windows",
    async () => {
      const rollback = new Error("Rollback registration fixture.");
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          const asOf = new Date("2031-03-02T12:00:00+05:30");
          const before = await readPlatformOverview(tx, asOf);
          const end = +new Date("2031-03-02T00:00:00+05:30");
          const period = 30 * 86400000;
          await tx.clinic.createMany({
            data: [
              end - 2 * period - 1,
              end - 2 * period,
              end - period,
              end - 1,
              end,
            ].map((time) => ({
              name: "Registration fixture",
              publicBookingSlug: "registration-" + randomUUID(),
              createdAt: new Date(time),
            })),
          });
          const after = await readPlatformOverview(tx, asOf);
          assert.equal(
            after.registrations.prior - before.registrations.prior,
            BigInt(1),
          );
          assert.equal(
            after.registrations.current - before.registrations.current,
            BigInt(2),
          );
          throw rollback;
        }),
        (error) => error === rollback,
      );
    },
  );
  await t.test(
    "platform overview counts each existing clinic once",
    async () => {
      const result = await readPlatformOverview(freshReader);
      assert.equal(result.total, await freshReader.clinic.count());
      assert.ok(result.total >= 2);
      const clinics = await freshReader.clinic.findMany({
        select: {
          billingSubscriptions: {
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 1,
            select: { status: true },
          },
        },
      });
      for (const [status, count] of Object.entries(result.counts)) {
        assert.equal(
          count,
          clinics.filter(
            (clinic) =>
              (clinic.billingSubscriptions[0]?.status ?? "NO_SUBSCRIPTION") ===
              status,
          ).length,
        );
      }
    },
  );
  await t.test(
    "platform operator grants require fresh read-only authorization",
    async () => {
      const operatorId = randomUUID();
      try {
        assert.equal(
          await hasPlatformPermission(freshReader, userAId, "VIEW_OVERVIEW"),
          false,
        );
        assert.equal(
          await hasPlatformPermission(freshReader, userBId, "VIEW_OVERVIEW"),
          false,
        );
        await prisma.platformOperatorGrant.create({
          data: { userId: operatorId, role: "VIEWER" },
        });
        assert.equal(
          await hasPlatformPermission(freshReader, operatorId, "VIEW_OVERVIEW"),
          true,
        );
        const denied = await supabaseA
          .from("platform_operator_grants")
          .select("userId");
        assert.equal(denied.error?.code, "42501");
        await prisma.platformOperatorGrant.update({
          where: { userId: operatorId },
          data: { revokedAt: new Date() },
        });
        assert.equal(
          await hasPlatformPermission(freshReader, operatorId, "VIEW_OVERVIEW"),
          false,
        );
      } finally {
        await prisma.platformOperatorGrant.deleteMany({
          where: { userId: operatorId },
        });
      }
    },
  );
  await t.test(
    "support intake serializes duplicates and scopes history",
    async () => {
      const identity = { clinicId: clinicAId, userId: userAId };
      const input = { category: "TECHNICAL", priority: "NORMAL" } as const;
      const rollback = new Error("Rollback synthetic intake.");
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          assert.equal(
            await createSupportTicket(tx, identity, input),
            "created",
          );
          assert.equal(
            await createSupportTicket(tx, identity, input),
            "existing",
          );
          assert.equal((await listOwnSupportTickets(tx, identity)).length, 1);
          assert.deepEqual(
            await listOwnSupportTickets(tx, {
              clinicId: clinicBId,
              userId: userBId,
            }),
            [],
          );
          assert.equal(
            await createSupportTicket(
              tx,
              { clinicId: clinicAId, userId: randomUUID() },
              input,
            ),
            "denied",
          );
          await tx.supportTicket.createMany({
            data: Array.from({ length: 19 }, () => ({
              clinicId: clinicAId,
              requesterUserId: userAId,
              category: "ACCOUNT" as const,
            })),
          });
          assert.equal(
            await createSupportTicket(tx, identity, {
              category: "SUBSCRIPTION",
              priority: "NORMAL",
            }),
            "limited",
          );
          throw rollback;
        }),
        (error) => error === rollback,
      );
    },
  );
  await t.test("support queue has independent durable access", async () => {
    const actor = randomUUID();
    const rollback = new Error("Rollback synthetic support queue.");
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await tx.platformOperatorGrant.create({
          data: { userId: actor, role: "SUPPORT_AGENT" },
        });
        assert.equal(
          await hasPlatformPermission(tx, actor, "VIEW_SUPPORT_QUEUE"),
          true,
        );
        assert.equal(
          await hasPlatformPermission(tx, actor, "VIEW_OVERVIEW"),
          false,
        );
        await recordPlatformAccess(
          tx,
          actor,
          "VIEW_SUPPORT_QUEUE",
          "AUTHORIZED",
        );
        const ticket = await tx.supportTicket.create({
          data: {
            clinicId: clinicAId,
            requesterUserId: userAId,
            category: "ACCOUNT",
            priority: "HIGH",
          },
        });
        const { rows } = await readSupportQueue(
          tx,
          supportQueueFilters({ clinicId: clinicAId, priority: "HIGH" }),
        );
        assert.ok(rows.some((row) => row.id === ticket.id));
        assert.ok(rows.every((row) => row.clinicId === clinicAId));
        await tx.platformOperatorGrant.update({
          where: { userId: actor },
          data: { revokedAt: new Date() },
        });
        assert.equal(
          await hasPlatformPermission(tx, actor, "VIEW_SUPPORT_QUEUE"),
          false,
        );
        throw rollback;
      }),
      (error) => error === rollback,
    );
  });
  await t.test("support transitions are authorized and atomic", async () => {
    const actor = randomUUID();
    const rollback = new Error("Rollback synthetic transition.");
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        const ticket = await tx.supportTicket.create({
          data: {
            clinicId: clinicAId,
            requesterUserId: userAId,
            category: "TECHNICAL",
          },
        });
        const input = {
          ticketId: ticket.id,
          fromStatus: "OPEN",
          toStatus: "IN_PROGRESS",
        } as const;
        assert.equal(await transitionSupportTicket(tx, actor, input), "denied");
        await tx.platformOperatorGrant.create({
          data: { userId: actor, role: "SUPPORT_AGENT" },
        });
        assert.equal(
          await transitionSupportTicket(tx, actor, input),
          "updated",
        );
        assert.equal(await transitionSupportTicket(tx, actor, input), "stale");
        assert.equal(
          await transitionSupportTicket(tx, actor, {
            ...input,
            fromStatus: "IN_PROGRESS",
            toStatus: "CLOSED",
          }),
          "invalid",
        );
        assert.equal(
          await tx.supportTicketTransition.count({
            where: { ticketId: ticket.id, actorUserId: actor },
          }),
          1,
        );
        assert.equal(
          (
            await tx.supportTicket.findUniqueOrThrow({
              where: { id: ticket.id },
            })
          ).status,
          "IN_PROGRESS",
        );
        const own = await listOwnSupportTickets(tx, {
          clinicId: clinicAId,
          userId: userAId,
        });
        const activity = own.find((row) => row.id === ticket.id)?.transitions;
        assert.equal(activity?.length, 1);
        assert.equal(activity?.[0].toStatus, "IN_PROGRESS");
        assert.equal(Object.hasOwn(activity![0], "actorUserId"), false);
        const foreign = await listOwnSupportTickets(tx, {
          clinicId: clinicBId,
          userId: userBId,
        });
        assert.ok(foreign.every((row) => row.id !== ticket.id));
        const { rows: queue } = await readSupportQueue(
          tx,
          supportQueueFilters({ ticketId: ticket.id, status: "ALL" }),
        );
        assert.equal(queue.length, 1);
        assert.equal(queue[0].transitions[0].actorUserId, actor);
        const operatorReply = await tx.supportTicketReply.create({
          data: {
            ticketId: ticket.id,
            clinicId: clinicAId,
            actorUserId: actor,
            senderRole: "OPERATOR",
            idempotencyKey: randomUUID(),
            body: "Synthetic support reply (not a notification payload).",
          },
        });
        const requesterReply = await tx.supportTicketReply.create({
          data: {
            ticketId: ticket.id,
            clinicId: clinicAId,
            actorUserId: userAId,
            senderRole: "CUSTOMER",
            idempotencyKey: randomUUID(),
            body: "Synthetic requester reply.",
          },
        });
        const options = { supportEnabled: true, now: new Date() };
        const notifications = await readNotificationCentre(
          tx,
          { clinicId: clinicAId, userId: userAId, role: "OWNER" },
          options,
        );
        assert.ok(
          notifications.events.some(
            (event) =>
              event.section === "support" && event.detail.includes(ticket.id),
          ),
        );
        const identity = {
          clinicId: clinicAId,
          userId: userAId,
          role: "OWNER",
        };
        const event = notifications.events.find(
          (entry) =>
            entry.key.startsWith("support:") &&
            entry.detail.includes(ticket.id),
        )!;
        const replyKey = "support-reply:" + operatorReply.id;
        const replyEvent = notifications.events.find(
          (entry) => entry.key === replyKey,
        );
        assert.ok(replyEvent);
        assert.equal(replyEvent.title, "DentalFlow support replied");
        assert.equal(replyEvent.section, "support");
        assert.ok(!JSON.stringify(replyEvent).includes(operatorReply.body));
        assert.ok(!JSON.stringify(replyEvent).includes(actor));
        assert.ok(
          notifications.events.every(
            (entry) => entry.key !== "support-reply:" + requesterReply.id,
          ),
        );
        assert.equal(
          await markNotificationReceipts(tx, identity, replyKey, options),
          "read",
        );
        assert.equal(
          await markNotificationReceipts(tx, identity, replyKey, options),
          "read",
        );
        assert.equal(
          await tx.notificationReadReceipt.count({
            where: {
              clinicId: clinicAId,
              userId: userAId,
              eventKey: replyKey,
            },
          }),
          1,
        );
        assert.equal(
          await markNotificationReceipts(tx, identity, event.key, options),
          "read",
        );
        assert.equal(
          await markNotificationReceipts(tx, identity, event.key, options),
          "read",
        );
        const reads = await readNotificationReceipts(
          tx,
          identity,
          notifications.events,
        );
        assert.ok(reads?.has(event.key));
        assert.ok(reads?.has(replyKey));
        assert.equal(
          await tx.notificationReadReceipt.count({
            where: {
              clinicId: clinicAId,
              userId: userAId,
              eventKey: event.key,
            },
          }),
          1,
        );
        assert.equal(
          await markNotificationReceipts(
            tx,
            identity,
            "support:" + randomUUID(),
            options,
          ),
          "empty",
        );
        const other = await readNotificationCentre(
          tx,
          { clinicId: clinicBId, userId: userBId, role: "STAFF" },
          options,
        );
        assert.ok(other.events.every((event) => event.section !== "billing"));
        assert.ok(other.events.every((event) => event.key !== replyKey));
        const foreignReads = await readNotificationReceipts(
          tx,
          { clinicId: clinicBId, userId: userBId, role: "STAFF" },
          notifications.events,
        );
        assert.equal(foreignReads?.size, 0);
        assert.ok(
          other.events.every((event) => !event.detail.includes(ticket.id)),
        );
        throw rollback;
      }),
      (error) => error === rollback,
    );
    const denied = await supabaseA
      .from("support_ticket_transitions")
      .select("id");
    assert.equal(denied.error?.code, "42501");
  });
  await t.test("support tickets are private and membership-bound", async () => {
    const denied = await supabaseA.from("support_tickets").select("id");
    assert.equal(denied.error?.code, "42501");
    const rollback = new Error("Rollback synthetic ticket.");
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        const ticket = await tx.supportTicket.create({
          data: {
            clinicId: clinicAId,
            requesterUserId: userAId,
            category: "TECHNICAL",
          },
        });
        assert.equal(ticket.status, "OPEN");
        assert.equal(ticket.priority, "NORMAL");
        assert.equal(
          await tx.supportTicket.count({
            where: { id: ticket.id, clinicId: clinicBId },
          }),
          0,
        );
        throw rollback;
      }),
      (error) => error === rollback,
    );
    await assert.rejects(
      prisma.supportTicket.create({
        data: {
          clinicId: clinicAId,
          requesterUserId: randomUUID(),
          category: "ACCOUNT",
        },
      }),
      (error) =>
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2003",
    );
  });
  await t.test(
    "coupon and support reply tables deny Data API roles",
    async () => {
      for (const table of [
        "platform_coupons",
        "platform_coupon_redemptions",
        "platform_coupon_redemption_transitions",
        "support_ticket_replies",
      ]) {
        const denied = await supabaseA.from(table).select("*").limit(1);
        assert.equal(denied.error?.code, "42501");
      }
    },
  );
  await t.test("platform audit is private and append-only", async () => {
    const actor = randomUUID();
    const denied = await supabaseA
      .from("platform_operator_audits")
      .select("id");
    assert.equal(denied.error?.code, "42501");
    const rollback = new Error("Rollback synthetic audit records.");
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await recordPlatformAccess(tx, actor, "VIEW_OVERVIEW", "AUTHORIZED");
        await recordPlatformAccess(tx, actor, "VIEW_OVERVIEW", "DENIED");
        const rows = await tx.platformOperatorAudit.findMany({
          where: { actorUserId: actor },
          orderBy: { outcome: "asc" },
        });
        assert.deepEqual(
          rows.map((row) => row.outcome),
          ["AUTHORIZED", "DENIED"],
        );
        await recordPlatformAccess(tx, actor, "VIEW_AUDIT_HISTORY", "DENIED");
        const history = await readAuditHistory(tx, "DENIED");
        assert.ok(history.length <= 50);
        assert.ok(history.every((row) => row.outcome === "DENIED"));
        assert.ok(
          history.some((row) => row.permission === "VIEW_AUDIT_HISTORY"),
        );
        const ticket = await tx.supportTicket.create({
          data: {
            clinicId: clinicAId,
            requesterUserId: userAId,
            category: "ACCOUNT",
          },
        });
        const operatorReply = await tx.supportTicketReply.create({
          data: {
            ticketId: ticket.id,
            clinicId: clinicAId,
            actorUserId: actor,
            senderRole: "OPERATOR",
            idempotencyKey: randomUUID(),
            body: "Synthetic private operator audit fixture.",
          },
        });
        const customerReply = await tx.supportTicketReply.create({
          data: {
            ticketId: ticket.id,
            clinicId: clinicAId,
            actorUserId: userAId,
            senderRole: "CUSTOMER",
            idempotencyKey: randomUUID(),
            body: "Synthetic private customer audit fixture.",
          },
        });
        const couponTerms = {
          code: "AUDIT-" + randomUUID().slice(0, 8).toUpperCase(),
          version: 1,
          actorUserId: actor,
          planCodes: ["STARTER_MONTHLY"],
          percent: 10,
          startsAt: new Date(),
          endsAt: new Date(Date.now() + 86_400_000),
          maxRedemptions: 10,
          firstSubscriptionOnly: true,
        };
        const draft = await tx.platformCouponDraft.create({
          data: { ...couponTerms, state: "DRAFT" },
        });
        const coupon = await tx.platformCoupon.create({
          data: {
            ...couponTerms,
            state: "ACTIVE",
            providerOfferId: "offer_AuditFixture",
          },
        });
        const asOf = new Date(Date.now() + 1_000);
        const baseHistory = await readAuditHistory(
          tx,
          "MUTATIONS",
          false,
          asOf,
        );
        const extended = await readAuditHistory(
          tx,
          "MUTATIONS",
          false,
          asOf,
          true,
        );
        const ids = [
          "support-reply:" + operatorReply.id,
          "coupon-draft:" + draft.id,
          "coupon:" + coupon.id,
        ];
        for (const id of ids) {
          assert.ok(!baseHistory.some((row) => row.id === id));
          assert.ok(
            extended.some((row) => row.id === id && row.actorUserId === actor),
          );
        }
        assert.ok(
          !extended.some(
            (row) => row.id === "support-reply:" + customerReply.id,
          ),
        );
        for (const privateValue of [
          operatorReply.body,
          customerReply.body,
          couponTerms.code,
          coupon.providerOfferId,
        ]) {
          assert.ok(!JSON.stringify(extended).includes(privateValue));
        }
        throw rollback;
      }),
      (error) => error === rollback,
    );
    await assert.rejects(
      prisma.$transaction(async (tx) => {
        await recordPlatformAccess(tx, actor, "VIEW_OVERVIEW", "AUTHORIZED");
        await tx.platformOperatorAudit.deleteMany({
          where: { actorUserId: actor },
        });
      }),
      /append-only/,
    );
    assert.equal(
      await freshReader.platformOperatorAudit.count({
        where: { actorUserId: actor },
      }),
      0,
    );
  });
  await t.test(
    "billing scan checkpoint resumes and excludes concurrent scans",
    () => exerciseBillingScanCheckpoint(prisma, freshReader, clinicAId),
  );
  await t.test(
    "billing notification lifecycle retries and records provider acceptance",
    () =>
      exerciseBillingNotificationLifecycle(
        prisma,
        clinicAId,
        userAId,
        clinicBId,
      ),
  );
  await t.test("billing notification queue, processing and owner history", () =>
    exerciseBillingQueue(prisma, clinicAId, userAId, clinicBId),
  );
  await t.test("billing delivery claims are fenced and tenant scoped", () =>
    exerciseBillingDelivery(prisma, clinicAId, userAId, clinicBId),
  );
  await t.test("applied migration checksums match committed SQL", async () => {
    const ledger = await freshReader.$queryRaw<
      Array<{
        migration_name: string;
        checksum: string;
        finished_at: Date | null;
        rolled_back_at: Date | null;
      }>
    >`
      SELECT migration_name, checksum, finished_at, rolled_back_at
      FROM public._prisma_migrations
    `;
    const args = ["scripts/migration-readiness.mjs"];
    const output = execFileSync(process.execPath, args, {
      input: JSON.stringify(ledger),
      encoding: "utf8",
    });
    const report = JSON.parse(output);
    assert.equal(report.status, "current");
    assert.equal(report.checksumMismatches, 0);
    assert.deepEqual(report.pending, []);
  });

  await t.test(
    "card-free enrollment, cross-clinic retries, expiry and data retention",
    () => exerciseCardFreeTrial(userAId, userBId),
  );
  await t.test("AutoPay lifecycle across six commercial plans", (context) =>
    exerciseAutoPayLifecycle(context),
  );
  await t.test(
    "discounted first payment failure and exact receipt recovery",
    () => exerciseDiscountedPaymentRecovery(userAId),
  );
  await t.test("AutoPay consent and unique claims", async () => {
    const deadline = Math.floor(Date.now() / 1000) * 1000 + 900000;
    const consent = {
      termsVersion: "autopay-v1",
      accepted: true,
      planVersionId: randomUUID(),
      subscriptionId: randomUUID(),
      amountMinor: 49900,
      currency: "INR",
      interval: "MONTH",
      intervalCount: 1,
      checkoutExpiresAt: deadline,
      firstChargeAt: deadline + TRIAL_DURATION,
    };
    try {
      const claim = await prisma.billingTrialClaim.create({
        data: { ownerId: userAId, clinicId: clinicAId, consent },
      });
      const stored = await freshReader.billingTrialClaim.findUniqueOrThrow({
        where: { ownerId: claim.ownerId },
      });
      assert.deepEqual(stored.consent, consent);
      const duplicates = await prisma.billingTrialClaim.createMany({
        data: [
          { ownerId: userAId, clinicId: clinicBId },
          { ownerId: userBId, clinicId: clinicAId },
        ],
        skipDuplicates: true,
      });
      assert.equal(duplicates.count, 0);
    } finally {
      await prisma.billingTrialClaim.deleteMany({
        where: { ownerId: userAId, clinicId: clinicAId },
      });
    }
  });

  const patientInput = patientInputSchema.parse({
    fullName: `${marker} Patient A`,
    phoneNumber: syntheticPhone(),
    whatsappOptIn: true,
    notes: "Synthetic integration-test record.",
  });
  const patientA = await createClinicPatient(clinicAId, patientInput);
  const persistedPatientA = await freshReader.patient.findFirst({
    where: { id: patientA.id, clinicId: clinicAId },
  });
  assert.ok(persistedPatientA);
  assert.equal(persistedPatientA.fullName, patientInput.fullName);

  await t.test(
    "patient portal isolates records and revokes access on email change",
    async () => {
      const emailA = `portal-a-${randomUUID()}@example.com`;
      const emailB = `portal-b-${randomUUID()}@example.com`;
      const newEmail = `portal-new-${randomUUID()}@example.com`;
      const inputA = patientInputSchema.parse({
        fullName: "Synthetic portal patient A",
        phoneNumber: syntheticPhone(),
        email: emailA,
        portalAccessEnabled: true,
        whatsappOptIn: false,
        notes: "",
      });
      const inputB = patientInputSchema.parse({
        ...inputA,
        fullName: "Synthetic portal patient B",
        phoneNumber: syntheticPhone(),
        email: emailB,
        notes: "",
      });
      const portalA = await createClinicPatient(clinicAId, inputA);
      const portalB = await createClinicPatient(clinicBId, inputB);
      try {
        const appointmentA = await prisma.appointment.create({
          data: {
            clinicId: clinicAId,
            patientId: portalA.id,
            scheduledAt: new Date("2099-01-01T09:00:00Z"),
            durationMinutes: 30,
            dentistName: "Synthetic dentist A",
            chairLabel: "Synthetic chair A",
            type: "Synthetic portal appointment A",
          },
        });
        const appointmentB = await prisma.appointment.create({
          data: {
            clinicId: clinicBId,
            patientId: portalB.id,
            scheduledAt: new Date("2099-01-01T09:00:00Z"),
            durationMinutes: 30,
            dentistName: "Synthetic dentist B",
            chairLabel: "Synthetic chair B",
            type: "Synthetic portal appointment B",
          },
        });
        const cancel = (email: string, appointmentId: string) => {
          return prisma.$transaction(
            (transaction) => {
              const requests =
                transaction.patientAppointmentCancellationRequest;
              return createAuthorizedCancellation(
                {
                  email,
                  appointmentId,
                  reason: "Synthetic cancellation",
                  now: new Date(),
                },
                (where) =>
                  transaction.appointment.findFirst({
                    where,
                    select: { id: true, clinicId: true, patientId: true },
                  }),
                async (clinicId) => {
                  const clinic = await transaction.$queryRaw<
                    Array<{ id: string }>
                  >`
                    SELECT id FROM public.clinics
                    WHERE id = ${clinicId}::uuid
                    FOR SHARE
                  `;
                  if (clinic.length !== 1) return true;
                  const latest =
                    await transaction.clinicAccessTransition.findFirst({
                      where: { clinicId },
                      orderBy: { version: "desc" },
                      select: { toSuspended: true },
                    });
                  return latest?.toSuspended ?? false;
                },
                (data) => requests.create({ data }),
              );
            },
            {
              isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            },
          );
        };
        assert.equal(await cancel(emailA, appointmentB.id), false);
        assert.equal(await cancel(emailB, appointmentA.id), false);

        const records = await listPatientPortalRecords(emailA.toUpperCase());
        assert.deepEqual(
          records.map((record) => record.id),
          [portalA.id],
        );
        assert.deepEqual(
          records.flatMap((record) =>
            record.appointments.map((appointment) => appointment.id),
          ),
          [appointmentA.id],
        );
        const otherRecords = await listPatientPortalRecords(emailB);
        assert.deepEqual(
          otherRecords.map((record) => record.id),
          [portalB.id],
        );
        assert.deepEqual(
          otherRecords.flatMap((record) =>
            record.appointments.map((appointment) => appointment.id),
          ),
          [appointmentB.id],
        );

        const previousAccess = await readClinicAccessState(
          freshReader,
          clinicAId,
        );
        const suspended = await prisma.clinicAccessTransition.create({
          data: {
            clinicId: clinicAId,
            actorUserId: userAId,
            version: previousAccess.version + 1,
            fromSuspended: previousAccess.suspended,
            toSuspended: true,
            reason: "POLICY",
          },
        });
        try {
          assert.equal(
            (await readClinicAccessState(freshReader, clinicAId)).suspended,
            true,
          );
          assert.equal(
            (await listPatientPortalRecords(emailA)).some(
              (patient) => patient.clinicId === clinicAId,
            ),
            false,
          );
          assert.equal(await cancel(emailA, appointmentA.id), false);
          await assert.rejects(
            prisma.clinicAccessTransition.updateMany({
              where: { id: suspended.id },
              data: { reason: "OWNER_REQUEST" },
            }),
          );
        } finally {
          await prisma.clinicAccessTransition.create({
            data: {
              clinicId: clinicAId,
              actorUserId: userAId,
              version: previousAccess.version + 2,
              fromSuspended: true,
              toSuspended: false,
              reason: "RESOLVED",
            },
          });
        }
        assert.equal(
          (await readClinicAccessState(freshReader, clinicAId)).suspended,
          false,
        );
        assert.deepEqual(
          (await listPatientPortalRecords(emailA)).map((patient) => patient.id),
          [portalA.id],
          "Reactivation must restore portal access without changing patient data.",
        );

        const changed = await updateClinicPatient(clinicAId, portalA.id, {
          ...inputA,
          email: newEmail,
        });
        assert.equal(changed, true);
        assert.deepEqual(await listPatientPortalRecords(emailA), []);
        assert.deepEqual(await listPatientPortalRecords(newEmail), []);
        assert.equal(await cancel(emailA, appointmentA.id), false);
        assert.equal(await cancel(newEmail, appointmentA.id), false);

        const reenabled = await updateClinicPatient(clinicAId, portalA.id, {
          ...inputA,
          email: newEmail,
          portalAccessEnabledAt: new Date(),
        });
        assert.equal(reenabled, true);
        assert.deepEqual(
          (await listPatientPortalRecords(newEmail)).map((record) => record.id),
          [portalA.id],
        );
        assert.equal(await cancel(newEmail, appointmentA.id), true);
        const requests = freshReader.patientAppointmentCancellationRequest;
        const request = await requests.findFirstOrThrow({
          where: { appointmentId: appointmentA.id },
        });
        assert.equal(request.clinicId, clinicAId);
        assert.equal(request.patientId, portalA.id);
        assert.equal(request.status, "PENDING");
        const isDuplicate = (error: unknown) =>
          error instanceof Error && "code" in error && error.code === "P2002";
        await assert.rejects(cancel(newEmail, appointmentA.id), isDuplicate);
        await prisma.patient.updateMany({
          where: { id: portalA.id, clinicId: clinicAId },
          data: { archivedAt: new Date() },
        });
        assert.deepEqual(await listPatientPortalRecords(newEmail), []);
        assert.equal(await cancel(newEmail, appointmentA.id), false);
      } finally {
        await prisma.patient.deleteMany({
          where: {
            OR: [
              { id: portalA.id, clinicId: clinicAId },
              { id: portalB.id, clinicId: clinicBId },
            ],
          },
        });
      }
    },
  );

  const planInput = createTreatmentPlanSchema.parse({
    type: TreatmentType.ROOT_CANAL,
    customName: "",
    notes: "Synthetic treatment plan.",
    totalVisits: 2,
    dueDates: ["2099-01-10", "2099-02-10"],
  });

  await t.test(
    "prescriptions preserve clinic scope, visit links, history, and amendments",
    async () => {
      const clinicAPlan = await createClinicTreatmentPlan(
        clinicAId,
        patientA.id,
        createTreatmentPlanSchema.parse({
          type: TreatmentType.CUSTOM,
          customName: "Synthetic prescription visit plan",
          notes: "",
          totalVisits: 1,
          dueDates: ["2099-01-10"],
        }),
      );
      const clinicAPlanWithVisits = await getClinicTreatmentPlan(
        clinicAId,
        patientA.id,
        clinicAPlan.id,
      );
      const clinicBPatient = await createClinicPatient(
        clinicBId,
        patientInputSchema.parse({
          fullName: `${marker} Prescription Patient B`,
          phoneNumber: syntheticPhone(),
          whatsappOptIn: false,
          notes: "",
        }),
      );
      const clinicBPlan = await createClinicTreatmentPlan(
        clinicBId,
        clinicBPatient.id,
        createTreatmentPlanSchema.parse({
          type: TreatmentType.CUSTOM,
          customName: "Synthetic other-clinic visit plan",
          notes: "",
          totalVisits: 1,
          dueDates: ["2099-01-11"],
        }),
      );
      const clinicBPlanWithVisits = await getClinicTreatmentPlan(
        clinicBId,
        clinicBPatient.id,
        clinicBPlan.id,
      );
      const clinicAVisit = clinicAPlanWithVisits?.visits[0];
      const clinicBVisit = clinicBPlanWithVisits?.visits[0];
      assert.ok(clinicAVisit);
      assert.ok(clinicBVisit);
      const input = createPrescriptionSchema.parse({
        visitId: clinicAVisit.id,
        prescriptionDate: "2026-11-02",
        followUpDate: "2026-11-12",
        diagnosisNotes: "Synthetic dentist-entered clinical note.",
        additionalAdvice: "Synthetic dentist-entered advice.",
        authorRegistrationNumber: "SYNTHETIC-REG-1",
        authorConfirmed: true,
        saveToCatalogue: true,
        medicines: [
          {
            medicineName: "Synthetic medicine one",
            dosage: "One unit",
            route: "Oral",
            frequency: "As directed",
            duration: "Three days",
            quantity: "3 tablets",
            instructions: "Synthetic instructions.",
          },
          {
            medicineName: "Synthetic medicine two",
            dosage: "One unit",
            route: "Topical",
            frequency: "Once daily",
            duration: "Five days",
            quantity: "1 tube",
            instructions: "",
          },
        ],
      });

      const original = await createDigitalPrescription(
        clinicAId,
        patientA.id,
        userAId,
        input,
      );

      const prescriptionCountBeforeCrossClinicInsert =
        await freshReader.digitalPrescription.count({
          where: { clinicId: clinicAId, patientId: patientA.id },
        });
      const {
        data: crossClinicPrescriptionInsert,
        error: crossClinicPrescriptionInsertError,
      } = await supabaseB
        .from("digital_prescriptions")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          visitId: clinicAVisit.id,
          authorUserId: userAId,
          prescriptionDate: "2026-11-02",
          diagnosisNotes: "Unauthorized cross-clinic prescription",
          clinicNameSnapshot: "Synthetic Clinic A",
          authorNameSnapshot: "Synthetic Dentist A",
          authorConfirmedAt: new Date().toISOString(),
        })
        .select("id");
      assert.ok(
        crossClinicPrescriptionInsertError ||
          !crossClinicPrescriptionInsert?.length,
        "Clinic B must not insert digital prescriptions into Clinic A.",
      );
      assert.equal(
        await freshReader.digitalPrescription.count({
          where: { clinicId: clinicAId, patientId: patientA.id },
        }),
        prescriptionCountBeforeCrossClinicInsert,
        "A cross-clinic browser insert must not add a prescription to Clinic A.",
      );

      const medicineCountBeforeCrossClinicInsert =
        await freshReader.digitalPrescriptionMedicine.count({
          where: { clinicId: clinicAId, patientId: patientA.id },
        });
      const {
        data: crossClinicMedicineInsert,
        error: crossClinicMedicineInsertError,
      } = await supabaseB
        .from("digital_prescription_medicines")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          prescriptionId: original.id,
          position: 99,
          medicineName: "Unauthorized cross-clinic medicine",
          dosage: "One unit",
          route: "Oral",
          frequency: "Once daily",
          duration: "One day",
          quantity: "1",
        })
        .select("id");
      assert.ok(
        crossClinicMedicineInsertError || !crossClinicMedicineInsert?.length,
        "Clinic B must not add medicines to Clinic A prescriptions.",
      );
      assert.equal(
        await freshReader.digitalPrescriptionMedicine.count({
          where: { clinicId: clinicAId, patientId: patientA.id },
        }),
        medicineCountBeforeCrossClinicInsert,
        "A cross-clinic browser insert must not add a medicine to Clinic A.",
      );

      const prescriptionAuditCountBeforeCrossClinicInsert =
        await freshReader.digitalPrescriptionAudit.count({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            prescriptionId: original.id,
          },
        });
      const {
        data: crossClinicPrescriptionAuditInsert,
        error: crossClinicPrescriptionAuditInsertError,
      } = await supabaseB
        .from("digital_prescription_audits")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          prescriptionId: original.id,
          actorUserId: userAId,
          action: "UNAUTHORIZED",
          note: "Unauthorized cross-clinic audit entry",
        })
        .select("id");
      assert.ok(
        crossClinicPrescriptionAuditInsertError ||
          !crossClinicPrescriptionAuditInsert?.length,
        "Clinic B must not insert audit entries for Clinic A prescriptions.",
      );
      assert.equal(
        await freshReader.digitalPrescriptionAudit.count({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            prescriptionId: original.id,
          },
        }),
        prescriptionAuditCountBeforeCrossClinicInsert,
        "A cross-clinic browser insert must not add a prescription audit entry.",
      );

      const originalPrescriptionAudit =
        await freshReader.digitalPrescriptionAudit.findFirstOrThrow({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            prescriptionId: original.id,
          },
        });
      const {
        data: crossClinicPrescriptionAuditUpdate,
        error: crossClinicPrescriptionAuditUpdateError,
      } = await supabaseB
        .from("digital_prescription_audits")
        .update({
          action: "TAMPERED",
          note: "Unauthorized cross-clinic audit modification",
        })
        .eq("id", originalPrescriptionAudit.id)
        .select("id");
      assert.ok(
        crossClinicPrescriptionAuditUpdateError ||
          !crossClinicPrescriptionAuditUpdate?.length,
        "Clinic B must not modify audit entries for Clinic A prescriptions.",
      );
      assert.equal(
        (
          await freshReader.digitalPrescriptionAudit.findUniqueOrThrow({
            where: { id: originalPrescriptionAudit.id },
          })
        ).action,
        "CREATED",
        "A cross-clinic browser update must leave the prescription audit action unchanged.",
      );

      const {
        data: crossClinicPrescriptionAuditDelete,
        error: crossClinicPrescriptionAuditDeleteError,
      } = await supabaseB
        .from("digital_prescription_audits")
        .delete()
        .eq("id", originalPrescriptionAudit.id)
        .select("id");
      assert.ok(
        crossClinicPrescriptionAuditDeleteError ||
          !crossClinicPrescriptionAuditDelete?.length,
        "Clinic B must not delete audit entries for Clinic A prescriptions.",
      );
      assert.equal(
        await freshReader.digitalPrescriptionAudit.count({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            prescriptionId: original.id,
          },
        }),
        prescriptionAuditCountBeforeCrossClinicInsert,
        "Cross-clinic browser mutations must not remove prescription audit history.",
      );

      const {
        data: crossClinicPrescriptionAuditRead,
        error: crossClinicPrescriptionAuditReadError,
      } = await supabaseB
        .from("digital_prescription_audits")
        .select("id, action, note")
        .eq("id", originalPrescriptionAudit.id);
      assertSupabaseReadIsolated(
        crossClinicPrescriptionAuditReadError,
        crossClinicPrescriptionAuditRead,
        "Clinic B must not read audit entries for Clinic A prescriptions.",
      );

      const originalPrescriptionMedicine =
        await freshReader.digitalPrescriptionMedicine.findFirstOrThrow({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            prescriptionId: original.id,
          },
          select: { id: true },
        });
      const {
        data: crossClinicPrescriptionMedicineRead,
        error: crossClinicPrescriptionMedicineReadError,
      } = await supabaseB
        .from("digital_prescription_medicines")
        .select("id, medicineName, dosage")
        .eq("id", originalPrescriptionMedicine.id);
      assertSupabaseReadIsolated(
        crossClinicPrescriptionMedicineReadError,
        crossClinicPrescriptionMedicineRead,
        "Clinic B must not read medicine details for Clinic A prescriptions.",
      );

      const {
        data: crossClinicPrescriptionRead,
        error: crossClinicPrescriptionReadError,
      } = await supabaseB
        .from("digital_prescriptions")
        .select("id, diagnosisNotes, additionalAdvice")
        .eq("id", original.id);
      assertSupabaseReadIsolated(
        crossClinicPrescriptionReadError,
        crossClinicPrescriptionRead,
        "Clinic B must not read prescription details for Clinic A patients.",
      );

      const originalHistory = await listPatientPrescriptions(
        clinicAId,
        patientA.id,
      );
      assert.equal(originalHistory.length, 1);
      assert.equal(originalHistory[0].medicines.length, 2);
      assert.equal(originalHistory[0].visitId, clinicAVisit.id);
      assert.equal(originalHistory[0].authorUserId, userAId);
      assert.equal(originalHistory[0].audits[0].action, "CREATED");
      await assert.rejects(
        prisma.digitalPrescription.update({
          where: { id: original.id },
          data: { diagnosisNotes: "Attempted overwrite must be rejected." },
        }),
      );
      await assert.rejects(
        prisma.digitalPrescriptionMedicine.create({
          data: {
            clinicId: clinicAId,
            patientId: patientA.id,
            prescriptionId: original.id,
            position: 2,
            medicineName: "Unapproved extra row",
            dosage: "One unit",
            route: "Oral",
            frequency: "Once",
            duration: "One day",
            quantity: "1",
          },
        }),
      );

      const catalogue =
        await listClinicPrescriptionMedicineCatalogue(clinicAId);
      const catalogueItem = catalogue.find(
        (item) => item.name === "Synthetic medicine one",
      );
      assert.ok(catalogueItem, "Manually entered medicine is reusable.");

      await assert.rejects(
        createDigitalPrescription(clinicAId, patientA.id, userAId, {
          ...input,
          visitId: clinicBVisit.id,
        }),
        PrescriptionVisitNotFoundError,
      );
      await assert.rejects(
        createDigitalPrescription(clinicAId, clinicBPatient.id, userAId, input),
        PrescriptionPatientNotFoundError,
      );
      await assert.rejects(
        createDigitalPrescription(clinicBId, clinicBPatient.id, userAId, {
          ...input,
          visitId: clinicBVisit.id,
        }),
        PrescriptionPatientNotFoundError,
      );

      const correctionInput = createPrescriptionSchema.parse({
        ...input,
        visitId: clinicAVisit.id,
        amendsPrescriptionId: original.id,
        amendmentReason: "Correcting the synthetic test record.",
        medicines: [
          {
            ...input.medicines[0],
            catalogueItemId: catalogueItem.id,
          },
        ],
      });
      const correction = await createDigitalPrescription(
        clinicAId,
        patientA.id,
        userAId,
        correctionInput,
      );
      const historyAfterCorrection = await listPatientPrescriptions(
        clinicAId,
        patientA.id,
      );
      assert.equal(historyAfterCorrection.length, 2);
      assert.equal(
        historyAfterCorrection.find((record) => record.id === original.id)
          ?.medicines.length,
        2,
        "Creating a correction must preserve the original prescription.",
      );
      assert.equal(
        historyAfterCorrection.find((record) => record.id === correction.id)
          ?.amendsPrescriptionId,
        original.id,
      );
      assert.equal(
        historyAfterCorrection.find((record) => record.id === correction.id)
          ?.audits[0].action,
        "AMENDED",
      );
      await assert.rejects(
        createDigitalPrescription(clinicAId, patientA.id, userAId, {
          ...correctionInput,
          medicines: input.medicines,
        }),
        PrescriptionAlreadyAmendedError,
      );
    },
  );

  await t.test(
    "treatment estimates enforce tenant scope, audit statuses, preserve versions, and avoid ledger entries",
    async () => {
      const clinicBPatient = await createClinicPatient(
        clinicBId,
        patientInputSchema.parse({
          fullName: `${marker} Estimate Patient B`,
          phoneNumber: syntheticPhone(),
          whatsappOptIn: false,
          notes: "",
        }),
      );
      const clinicAPlan = await createClinicTreatmentPlan(
        clinicAId,
        patientA.id,
        createTreatmentPlanSchema.parse({
          type: TreatmentType.CUSTOM,
          customName: "Synthetic estimate plan A",
          notes: "",
          totalVisits: 1,
          dueDates: ["2099-03-10"],
        }),
      );
      const clinicBPlan = await createClinicTreatmentPlan(
        clinicBId,
        clinicBPatient.id,
        createTreatmentPlanSchema.parse({
          type: TreatmentType.CUSTOM,
          customName: "Synthetic estimate plan B",
          notes: "",
          totalVisits: 1,
          dueDates: ["2099-03-11"],
        }),
      );
      const procedureA = await prisma.treatmentCatalogueItem.create({
        data: {
          clinicId: clinicAId,
          name: `${marker} estimate procedure A`,
          description: "Synthetic procedure description.",
          defaultPrice: "1250.00",
        },
      });
      const procedureB = await prisma.treatmentCatalogueItem.create({
        data: {
          clinicId: clinicBId,
          name: `${marker} estimate procedure B`,
          defaultPrice: "100.00",
        },
      });
      const input = createTreatmentEstimateSchema.parse({
        estimateDate: "2026-11-02",
        validityDate: "2099-12-31",
        discountAmount: "100.00",
        taxRate: "18.00",
        dentistRegistrationNumber: "SYNTHETIC-DENTIST-1",
        notes: "Synthetic estimate notes.",
        terms: "Synthetic validity terms.",
        lines: [
          {
            catalogueItemId: procedureA.id,
            description: "Custom quote description",
            quantity: 2,
            unitPrice: "1250.00",
          },
          {
            catalogueItemId: "",
            description: "Additional manually entered procedure",
            quantity: 1,
            unitPrice: "500.00",
          },
        ],
      });
      const clinicBEstimateInput = createTreatmentEstimateSchema.parse({
        ...input,
        lines: [
          {
            catalogueItemId: procedureB.id,
            description: "Synthetic clinic B procedure",
            quantity: 1,
            unitPrice: "100.00",
          },
        ],
        discountAmount: "0",
        taxRate: "0",
      });
      const clinicBEstimate = await createTreatmentEstimate(
        clinicBId,
        clinicBPatient.id,
        userBId,
        clinicBPlan.id,
        clinicBEstimateInput,
      );
      await assert.rejects(
        transitionTreatmentEstimate(
          clinicBId,
          clinicBPatient.id,
          clinicBEstimate.id,
          userAId,
          TreatmentEstimateStatus.SENT,
        ),
        TreatmentEstimateActorNotAuthorizedError,
      );

      const estimate = await createTreatmentEstimate(
        clinicAId,
        patientA.id,
        userAId,
        clinicAPlan.id,
        input,
      );
      const history = await listPatientTreatmentEstimates(
        clinicAId,
        patientA.id,
      );
      assert.equal(history.length, 1);
      assert.equal(history[0].subtotal.toFixed(2), "3000.00");
      assert.equal(history[0].discountAmount.toFixed(2), "100.00");
      assert.equal(history[0].taxAmount.toFixed(2), "522.00");
      assert.equal(history[0].totalAmount.toFixed(2), "3422.00");
      assert.equal(history[0].createdBy.user.displayName, `${marker} A`);

      await assert.rejects(
        createTreatmentEstimate(
          clinicAId,
          patientA.id,
          userAId,
          clinicAPlan.id,
          createTreatmentEstimateSchema.parse({
            ...input,
            lines: [
              {
                catalogueItemId: procedureB.id,
                description: "Cross-clinic procedure",
                quantity: 1,
                unitPrice: "100.00",
              },
            ],
            discountAmount: "0",
            taxRate: "0",
          }),
        ),
        TreatmentEstimateProcedureError,
      );
      await assert.rejects(
        createTreatmentEstimate(
          clinicAId,
          clinicBPatient.id,
          userAId,
          clinicBPlan.id,
          input,
        ),
        TreatmentEstimateSourceNotFoundError,
      );
      await assert.rejects(
        createTreatmentEstimate(
          clinicBId,
          clinicBPatient.id,
          userAId,
          clinicBPlan.id,
          input,
        ),
        TreatmentEstimateSourceNotFoundError,
      );
      assert.equal(
        await getClinicTreatmentEstimate(clinicBId, patientA.id, estimate.id),
        null,
      );

      await transitionTreatmentEstimate(
        clinicAId,
        patientA.id,
        estimate.id,
        userAId,
        TreatmentEstimateStatus.SENT,
      );
      await assert.rejects(
        transitionTreatmentEstimate(
          clinicAId,
          patientA.id,
          estimate.id,
          userAId,
          TreatmentEstimateStatus.CONVERTED,
        ),
        TreatmentEstimateTransitionError,
      );
      await transitionTreatmentEstimate(
        clinicAId,
        patientA.id,
        estimate.id,
        userAId,
        TreatmentEstimateStatus.ACCEPTED,
        "Patient accepted synthetic quotation.",
      );
      const financialEntriesBefore = await prisma.treatmentFinancialEntry.count(
        {
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            treatmentPlanId: clinicAPlan.id,
          },
        },
      );
      await transitionTreatmentEstimate(
        clinicAId,
        patientA.id,
        estimate.id,
        userAId,
        TreatmentEstimateStatus.CONVERTED,
      );
      const financialEntriesAfter = await prisma.treatmentFinancialEntry.count({
        where: {
          clinicId: clinicAId,
          patientId: patientA.id,
          treatmentPlanId: clinicAPlan.id,
        },
      });
      assert.equal(financialEntriesAfter, financialEntriesBefore);

      const revisionInput = createTreatmentEstimateSchema.parse({
        ...input,
        revisionOfEstimateId: estimate.id,
        revisionReason: "Updated synthetic procedure pricing.",
        discountAmount: "0.00",
        lines: [
          {
            catalogueItemId: "",
            description: "Revised synthetic procedure",
            quantity: 1,
            unitPrice: "2200.00",
          },
        ],
      });
      const revision = await createTreatmentEstimate(
        clinicAId,
        patientA.id,
        userAId,
        clinicAPlan.id,
        revisionInput,
      );
      const revisedHistory = await listPatientTreatmentEstimates(
        clinicAId,
        patientA.id,
      );
      const revisedEstimateDetails = await getClinicTreatmentEstimate(
        clinicAId,
        patientA.id,
        revision.id,
      );
      assert.equal(revisedHistory.length, 2);
      assert.equal(
        revisedHistory.find((record) => record.id === estimate.id)?.status,
        TreatmentEstimateStatus.CONVERTED,
        "A revision must not mutate the accepted historical quotation.",
      );
      assert.equal(
        revisedHistory.find((record) => record.id === revision.id)?.version,
        2,
      );
      assert.equal(revisedEstimateDetails?.audits[0].action, "REVISED");
      await assert.rejects(
        prisma.treatmentEstimate.update({
          where: { id: estimate.id },
          data: { totalAmount: "0.00" },
        }),
      );
      await assert.rejects(
        prisma.treatmentEstimateLine.updateMany({
          where: { estimateId: estimate.id },
          data: { description: "Overwritten historical line" },
        }),
      );
    },
  );

  await t.test(
    "billing webhooks are idempotent, ordered, and scoped to their clinic",
    async (billingTest) => {
      const billingPlan = await prisma.billingPlanVersion.create({
        data: {
          code: `integration-${randomUUID()}`,
          version: 1,
          displayName: `${marker} Billing Plan`,
          currency: "INR",
          amountMinor: 50000,
          interval: BillingInterval.MONTH,
          intervalCount: 1,
          totalBillingCycles: 12,
          trialDays: 14,
          graceDays: 7,
          entitlements: { maxPatients: 1, maxMonthlyAppointments: 1 },
          providerPlanId: `plan_${randomUUID().replaceAll("-", "")}`,
          availableForSale: true,
        },
      });
      const nextPlan = await prisma.billingPlanVersion.create({
        data: {
          code: `integration-renewal-${randomUUID()}`,
          version: 1,
          displayName: `${marker} Renewal Plan`,
          currency: "INR",
          amountMinor: 75000,
          interval: BillingInterval.MONTH,
          intervalCount: 1,
          totalBillingCycles: 12,
          trialDays: 0,
          graceDays: 7,
          entitlements: { maxPatients: 2 },
          providerPlanId: `plan_${randomUUID().replaceAll("-", "")}`,
          availableForSale: true,
        },
      });
      const providerSubscriptionA = `sub_${randomUUID().replaceAll("-", "")}`;
      const providerSubscriptionB = `sub_${randomUUID().replaceAll("-", "")}`;
      const trialStartedAt = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const trialEndsAt = new Date(
        trialStartedAt.getTime() + 14 * 24 * 60 * 60 * 1000,
      );
      await prisma.clinicSubscription.deleteMany({
        where: { clinicId: { in: [clinicAId, clinicBId] } },
      });
      const subscriptionA = await prisma.clinicSubscription.create({
        data: {
          clinicId: clinicAId,
          planVersionId: billingPlan.id,
          // Provider-free fixture for capacity checks before checkout.
          status: BillingSubscriptionStatus.ACTIVE,
          trialStartedAt,
          trialEndsAt,
          currentPeriodStart: trialStartedAt,
          currentPeriodEnd: new Date(
            trialStartedAt.getTime() + 30 * 24 * 60 * 60 * 1000,
          ),
        },
      });
      const subscriptionB = await prisma.clinicSubscription.create({
        data: {
          clinicId: clinicBId,
          planVersionId: billingPlan.id,
          status: BillingSubscriptionStatus.CHECKOUT_PENDING,
          providerSubscriptionId: providerSubscriptionB,
        },
      });
      const paymentForB = `pay_${randomUUID().replaceAll("-", "")}`;
      const webhookEventIds: string[] = [];
      let capTestAppointmentId: string | undefined;

      try {
        await assert.rejects(
          createClinicPatient(
            clinicAId,
            patientInputSchema.parse({
              fullName: `${marker} over-limit patient`,
              phoneNumber: syntheticPhone(),
              whatsappOptIn: false,
              notes: "",
            }),
          ),
          BillingLimitReachedError,
        );
        const capTestDentist = await prisma.clinicDentist.create({
          data: { clinicId: clinicAId, name: `${marker} billing dentist` },
          select: { id: true },
        });
        const capTestChair = await prisma.treatmentChair.create({
          data: { clinicId: clinicAId, label: `${marker} billing chair` },
          select: { id: true },
        });
        const appointmentBase = {
          patientId: patientA.id,
          treatmentVisitId: "",
          dentistId: capTestDentist.id,
          chairId: capTestChair.id,
          date: "2099-12-30",
          durationMinutes: "30",
          dentistName: `${marker} billing limit`,
          chairLabel: `${marker} billing chair`,
          type: "Review",
          notes: "",
        };
        const capTestAppointment = await createClinicAppointment(
          clinicAId,
          createAppointmentSchema.parse({
            ...appointmentBase,
            time: "09:30",
          }),
        );
        capTestAppointmentId = capTestAppointment.id;
        await assert.rejects(
          createClinicAppointment(
            clinicAId,
            createAppointmentSchema.parse({
              ...appointmentBase,
              time: "10:30",
            }),
          ),
          BillingLimitReachedError,
        );

        await billingTest.test(
          "a verified mandate activates only the reserved trial and rejects early billing",
          async () => {
            const epochSeconds = Math.floor(Date.now() / 1000);
            const attemptedAt = new Date(epochSeconds * 1000);
            const authorizationMs = TRIAL_AUTHORIZATION_WINDOW;
            const deadline = new Date(+attemptedAt + authorizationMs);
            const endsAt = new Date(+deadline + TRIAL_DURATION);
            await assert.rejects(
              prisma.clinicSubscription.update({
                where: { id: subscriptionB.id },
                data: {
                  checkoutExpiresAt: deadline,
                  trialEndsAt: new Date(+endsAt - 1000),
                },
              }),
              /clinic_subscriptions_trial_dates_check/,
            );
            await assert.rejects(
              prisma.clinicSubscription.update({
                where: { id: subscriptionB.id },
                data: {
                  status: "TRIALING",
                  checkoutExpiresAt: deadline,
                  trialEndsAt: endsAt,
                },
              }),
              /clinic_subscriptions_trial_dates_check/,
            );
            await prisma.clinicSubscription.update({
              where: { id: subscriptionB.id },
              data: {
                checkoutExpiresAt: deadline,
                trialEndsAt: endsAt,
                providerCheckoutAttemptedAt: attemptedAt,
              },
            });
            const send = async (
              eventType: string,
              status: string,
              planId: string | undefined,
              payment?: { id: string; status: string },
            ) => {
              const id = `evt_${randomUUID().replaceAll("-", "")}`;
              webhookEventIds.push(id);
              return processRazorpayWebhook(
                id,
                subscriptionWebhookBody(
                  eventType,
                  providerSubscriptionB,
                  status,
                  attemptedAt,
                  payment,
                  clinicBId,
                  planId,
                ),
              );
            };
            try {
              await assert.rejects(
                send("subscription.authenticated", "authenticated", "wrong"),
                /does not match its reservation/,
              );
              assert.equal(
                await send(
                  "subscription.authenticated",
                  "authenticated",
                  billingPlan.providerPlanId ?? undefined,
                ),
                "processed",
              );
              const authorized =
                await freshReader.clinicSubscription.findUniqueOrThrow({
                  where: { id: subscriptionB.id },
                });
              assert.equal(authorized.status, "TRIALING");
              assert.equal(+authorized.trialStartedAt!, +attemptedAt);
              const hasAccess = canUsePaidEntitlements(authorized, attemptedAt);
              assert.equal(hasAccess, true);
              assert.equal(canUsePaidEntitlements(authorized, endsAt), false);
              await assert.rejects(
                send(
                  "subscription.charged",
                  "active",
                  billingPlan.providerPlanId ?? undefined,
                  {
                    id: `pay_${randomUUID().replaceAll("-", "")}`,
                    status: "captured",
                  },
                ),
                /does not match the scheduled billing period/,
              );
              assert.equal(
                await prisma.billingPayment.count({
                  where: { subscriptionId: subscriptionB.id },
                }),
                0,
              );
            } finally {
              await prisma.clinicSubscription.update({
                where: { id: subscriptionB.id },
                data: {
                  status: "CHECKOUT_PENDING",
                  checkoutExpiresAt: null,
                  trialStartedAt: null,
                  trialEndsAt: null,
                  providerCheckoutAttemptedAt: null,
                  lastProviderEventCreatedAt: null,
                  providerCustomerId: null,
                },
              });
            }
          },
        );

        await billingTest.test(
          "a scheduled cancellation preserves unpaid checkout restrictions",
          async (context) => {
            const originalId = process.env.RAZORPAY_KEY_ID;
            const originalSecret = process.env.RAZORPAY_KEY_SECRET;
            context.after(() => {
              if (originalId === undefined) delete process.env.RAZORPAY_KEY_ID;
              else process.env.RAZORPAY_KEY_ID = originalId;
              if (originalSecret === undefined)
                delete process.env.RAZORPAY_KEY_SECRET;
              else process.env.RAZORPAY_KEY_SECRET = originalSecret;
            });
            process.env.RAZORPAY_KEY_ID = "rzp_test_fixture";
            process.env.RAZORPAY_KEY_SECRET = "fixture";
            let scheduledEnd: number | null = null;
            context.mock.method(
              globalThis,
              "fetch",
              async (url: string, options: RequestInit) => {
                assert.equal(
                  url,
                  "https://api.razorpay.com/v1/subscriptions/" +
                    providerSubscriptionB +
                    "/cancel",
                );
                assert.equal(options.method, "POST");
                return Response.json(
                  scheduledEnd === null
                    ? {
                        id: providerSubscriptionB,
                        status: "created",
                        current_end: null,
                      }
                    : {
                        id: providerSubscriptionB,
                        status: "active",
                        current_end: scheduledEnd,
                        has_scheduled_changes: true,
                        schedule_change_at: "cycle_end",
                        change_scheduled_at: scheduledEnd,
                      },
                );
              },
            );
            await assert.rejects(
              cancelClinicSubscriptionAtPeriodEnd(clinicBId),
              BillingCheckoutConflictError,
            );
            const unconfirmed =
              await freshReader.clinicSubscription.findUniqueOrThrow({
                where: { id: subscriptionB.id },
              });
            assert.equal(unconfirmed.cancelAtPeriodEnd, false);
            assert.equal(
              unconfirmed.status,
              BillingSubscriptionStatus.CHECKOUT_PENDING,
            );

            scheduledEnd = Math.floor(Date.now() / 1000) + 86_400;
            await prisma.clinicSubscription.update({
              where: { id: subscriptionB.id },
              data: {
                currentPeriodStart: new Date((scheduledEnd - 86_400) * 1000),
                currentPeriodEnd: new Date(scheduledEnd * 1000),
              },
            });
            try {
              assert.equal(
                await cancelClinicSubscriptionAtPeriodEnd(clinicBId),
                "scheduled",
              );
              const stored =
                await freshReader.clinicSubscription.findUniqueOrThrow({
                  where: { id: subscriptionB.id },
                });
              assert.equal(stored.cancelAtPeriodEnd, true);
              assert.equal(
                stored.status,
                BillingSubscriptionStatus.CHECKOUT_PENDING,
              );
            } finally {
              await prisma.clinicSubscription.update({
                where: { id: subscriptionB.id },
                data: {
                  currentPeriodStart: unconfirmed.currentPeriodStart,
                  currentPeriodEnd: unconfirmed.currentPeriodEnd,
                },
              });
            }
          },
        );

        await prisma.billingPayment.create({
          data: {
            clinicId: clinicBId,
            subscriptionId: subscriptionB.id,
            providerPaymentId: paymentForB,
            amountMinor: 50000,
            currency: "INR",
            status: BillingPaymentStatus.SUCCEEDED,
            paidAt: trialStartedAt,
          },
        });

        const receiptsAsOf = new Date(trialStartedAt.getTime() + 1);
        const receipts = await readRecordedReceipts(freshReader, receiptsAsOf);
        assert.ok(receipts.amountMinor >= BigInt(50000));
        assert.ok(receipts.count >= BigInt(1));

        const submit = async (
          eventType: string,
          status: string,
          offsetMs: number,
          payment?: {
            id: string;
            status: string;
            errorCode?: string;
            amount?: number;
            currency?: string;
            invoiceId?: string | null;
          },
          eventId = `evt_${randomUUID().replaceAll("-", "")}`,
        ) => {
          webhookEventIds.push(eventId);
          const result = await processRazorpayWebhook(
            eventId,
            subscriptionWebhookBody(
              eventType,
              providerSubscriptionA,
              status,
              new Date(trialStartedAt.getTime() + offsetMs),
              payment,
              clinicBId,
              billingPlan.providerPlanId ?? undefined,
            ),
          );
          return result;
        };

        await prisma.clinicSubscription.update({
          where: { id: subscriptionA.id },
          data: { providerSubscriptionId: providerSubscriptionA },
        });

        const reusedPaymentEventId = `evt_${randomUUID().replaceAll("-", "")}`;
        const rejectedPaymentEvent = submit(
          "subscription.charged",
          "active",
          500,
          { id: paymentForB, status: "captured" },
          reusedPaymentEventId,
        );
        await assert.rejects(
          rejectedPaymentEvent,
          /The provider payment is associated with another clinic/,
        );

        const preservedClinicBPayment =
          await freshReader.billingPayment.findUniqueOrThrow({
            where: {
              providerPaymentId: paymentForB,
            },
          });
        const clinicAPaymentCount = await freshReader.billingPayment.count({
          where: {
            providerPaymentId: paymentForB,
            clinicId: clinicAId,
          },
        });
        const rejectedWebhookEvent =
          await freshReader.billingWebhookEvent.findUniqueOrThrow({
            where: {
              providerEventId: reusedPaymentEventId,
            },
          });

        assert.equal(preservedClinicBPayment.clinicId, clinicBId);
        assert.equal(preservedClinicBPayment.subscriptionId, subscriptionB.id);
        assert.equal(
          preservedClinicBPayment.status,
          BillingPaymentStatus.SUCCEEDED,
        );
        assert.equal(clinicAPaymentCount, 0);
        assert.equal(rejectedWebhookEvent.status, "FAILED");

        const invalidPaymentCases = [
          {
            label: "uncaptured charge",
            payment: {
              id: `pay_${randomUUID().replaceAll("-", "")}`,
              status: "authorized",
            },
          },
          {
            label: "amount mismatch",
            payment: {
              id: `pay_${randomUUID().replaceAll("-", "")}`,
              status: "captured",
              amount: 49999,
            },
          },
          {
            label: "currency mismatch",
            payment: {
              id: `pay_${randomUUID().replaceAll("-", "")}`,
              status: "captured",
              currency: "USD",
            },
          },
        ];

        for (let index = 0; index < invalidPaymentCases.length; index += 1) {
          const invalidCase = invalidPaymentCases[index];
          const invalidEventId = `evt_${randomUUID().replaceAll("-", "")}`;
          const invalidPaymentBody = subscriptionWebhookBody(
            "subscription.charged",
            providerSubscriptionA,
            "active",
            new Date(trialStartedAt.getTime() + 600 + index),
            invalidCase.payment,
            clinicBId,
            billingPlan.providerPlanId ?? undefined,
          );
          webhookEventIds.push(invalidEventId);
          await assert.rejects(
            processRazorpayWebhook(invalidEventId, invalidPaymentBody),
            /provider payment (status|amount or currency)/,
            invalidCase.label,
          );
          assert.equal(
            await freshReader.billingPayment.count({
              where: { providerPaymentId: invalidCase.payment.id },
            }),
            0,
            `${invalidCase.label} must not create a successful billing payment.`,
          );
          const invalidEvent =
            await freshReader.billingWebhookEvent.findUniqueOrThrow({
              where: { providerEventId: invalidEventId },
            });
          assert.equal(invalidEvent.status, "FAILED");
        }

        await prisma.clinicSubscription.update({
          where: { id: subscriptionA.id },
          data: {
            status: BillingSubscriptionStatus.CHECKOUT_PENDING,
            trialEndsAt: null,
            trialStartedAt: null,
          },
        });
        // Clinic B has a successful payment. Its receipt cannot activate Clinic A.
        await submit("subscription.activated", "active", 3_000);
        const authenticatedEventId = `evt_${randomUUID().replaceAll("-", "")}`;
        assert.equal(
          await submit(
            "subscription.authenticated",
            "authenticated",
            0,
            undefined,
            authenticatedEventId,
          ),
          "processed",
        );
        assert.equal(
          (
            await freshReader.clinicSubscription.findUniqueOrThrow({
              where: { id: subscriptionA.id },
            })
          ).status,
          BillingSubscriptionStatus.CHECKOUT_PENDING,
        );

        const missingPaymentEventId = `evt_${randomUUID().replaceAll("-", "")}`;
        await assert.rejects(
          processRazorpayWebhook(
            missingPaymentEventId,
            subscriptionWebhookBody(
              "subscription.charged",
              providerSubscriptionA,
              "active",
              new Date(trialStartedAt.getTime() + 250),
            ),
          ),
          /must include its provider payment entity/,
        );
        assert.equal(
          await freshReader.billingWebhookEvent.count({
            where: { providerEventId: missingPaymentEventId },
          }),
          0,
          "A charge event without a payment entity must not be accepted.",
        );

        const firstPayment = `pay_${randomUUID().replaceAll("-", "")}`;
        const chargeEventId = `evt_${randomUUID().replaceAll("-", "")}`;
        const chargeBody = subscriptionWebhookBody(
          "subscription.charged",
          providerSubscriptionA,
          "active",
          new Date(trialStartedAt.getTime() + 1_000),
          { id: firstPayment, status: "captured" },
          clinicBId,
          billingPlan.providerPlanId ?? undefined,
        );
        webhookEventIds.push(chargeEventId);
        assert.equal(
          await processRazorpayWebhook(chargeEventId, chargeBody),
          "processed",
        );
        assert.equal(
          await processRazorpayWebhook(chargeEventId, chargeBody),
          "duplicate",
        );

        assert.equal(
          (
            await freshReader.clinicSubscription.findUniqueOrThrow({
              where: { id: subscriptionA.id },
            })
          ).status,
          BillingSubscriptionStatus.ACTIVE,
          "The earlier captured charge must activate the checkout exactly once.",
        );
        await submit("subscription.pending", "pending", 1_500, {
          id: firstPayment,
          status: "failed",
        });
        const afterLateFailure =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(afterLateFailure.status, BillingSubscriptionStatus.ACTIVE);
        const failedPayment = `pay_${randomUUID().replaceAll("-", "")}`;
        await submit("subscription.pending", "pending", 2_000, {
          id: failedPayment,
          status: "failed",
          errorCode: "PAYMENT_FAILED",
          invoiceId: null,
        });
        const failedState =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(failedState.status, BillingSubscriptionStatus.PAST_DUE);
        const graceUntil = failedState.graceUntil;
        assert.ok(graceUntil);

        await submit("subscription.charged", "active", 2_500, {
          id: firstPayment,
          status: "captured",
        });
        const afterChargeReplay =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(
          afterChargeReplay.status,
          BillingSubscriptionStatus.PAST_DUE,
        );
        assert.equal(
          afterChargeReplay.graceUntil?.getTime(),
          graceUntil.getTime(),
        );

        await submit("subscription.paused", "paused", 3_000);
        await submit("subscription.resumed", "active", 4_000);
        const unpaidResume =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(unpaidResume.status, BillingSubscriptionStatus.PAUSED);
        assert.equal(unpaidResume.graceUntil?.getTime(), graceUntil.getTime());

        await submit("subscription.halted", "halted", 5_000, {
          id: failedPayment,
          status: "failed",
          errorCode: "PAYMENT_FAILED",
          invoiceId: null,
        });
        const haltedState =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(haltedState.graceUntil?.getTime(), graceUntil.getTime());
        assert.equal(
          haltedState.currentPeriodEnd?.getTime(),
          failedState.currentPeriodEnd?.getTime(),
        );
        const recoveryEventId = `evt_${randomUUID().replaceAll("-", "")}`;
        await submit(
          "subscription.charged",
          "active",
          5_000,
          { id: failedPayment, status: "captured" },
          recoveryEventId,
        );

        // Provider timestamps are expressed in whole seconds.
        const recoveredState =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(recoveredState.status, BillingSubscriptionStatus.ACTIVE);
        assert.equal(recoveredState.graceUntil, null);
        const finalizedRecovery =
          await freshReader.billingWebhookEvent.findUniqueOrThrow({
            where: { providerEventId: recoveryEventId },
          });
        assert.equal(finalizedRecovery.status, "PROCESSED");
        const recoveredPayment =
          await freshReader.billingPayment.findUniqueOrThrow({
            where: { providerPaymentId: failedPayment },
          });
        assert.equal(
          recoveredPayment.providerInvoiceId,
          failedPayment.replace(/^pay_/, "inv_"),
        );
        assert.equal(recoveredPayment.status, BillingPaymentStatus.SUCCEEDED);

        const conflictingInvoiceEventId = `evt_${randomUUID().replaceAll("-", "")}`;
        await assert.rejects(
          submit(
            "subscription.charged",
            "active",
            6_000,
            {
              id: failedPayment,
              status: "captured",
              invoiceId: "inv_conflicting_fixture",
            },
            conflictingInvoiceEventId,
          ),
          /provider invoice does not match/,
        );
        const preservedInvoice =
          await freshReader.billingPayment.findUniqueOrThrow({
            where: { providerPaymentId: failedPayment },
          });
        assert.equal(
          preservedInvoice.providerInvoiceId,
          recoveredPayment.providerInvoiceId,
        );

        const renewalTime = recoveredState.currentPeriodEnd;
        assert.ok(renewalTime);
        assert.ok(nextPlan.providerPlanId);
        await billingTest.test(
          "ineligible changes stay retryable and concurrent retries issue one PATCH even when the response is lost",
          async (context) => {
            const env = process.env;
            context.after(() => {
              process.env = env;
            });
            process.env = {
              ...env,
              RAZORPAY_KEY_ID: "rzp_test_fixture",
              RAZORPAY_KEY_SECRET: "fixture",
            };
            let method = "upi";
            let patches = 0;
            context.mock.method(
              globalThis,
              "fetch",
              async (url: string, init: RequestInit) => {
                assert.equal(
                  url,
                  "https://api.razorpay.com/v1/subscriptions/" +
                    providerSubscriptionA,
                );
                if (init.method === "GET")
                  return Response.json({
                    id: providerSubscriptionA,
                    status: "active",
                    payment_method: method,
                    plan_id: billingPlan.providerPlanId,
                    current_end: +renewalTime / 1000,
                    has_scheduled_changes: false,
                  });
                assert.equal(init.method, "PATCH");
                patches++;
                throw new Error("Simulated lost provider reply");
              },
            );
            const change = () =>
              scheduleClinicPlanChange(clinicAId, nextPlan.id);
            const read = () =>
              freshReader.clinicSubscription.findUniqueOrThrow({
                where: { id: subscriptionA.id },
              });
            await assert.rejects(change(), BillingPlanChangeUnavailableError);
            assert.deepEqual(await read(), recoveredState);
            method = "card";
            const results = await Promise.allSettled([change(), change()]);
            assert.ok(
              results.some(
                (r) =>
                  r.status === "rejected" &&
                  r.reason.message === "Simulated lost provider reply",
              ),
            );
            assert.ok(
              results.some(
                (r) =>
                  r.status === "rejected" &&
                  (r.reason instanceof BillingPlanChangeAlreadyScheduledError ||
                    r.reason instanceof BillingPlanChangeUnavailableError),
              ),
            );
            await assert.rejects(
              change(),
              BillingPlanChangeAlreadyScheduledError,
            );
            assert.equal(patches, 1);
            const reserved = await read();
            assert.equal(reserved.planVersionId, billingPlan.id);
            assert.equal(reserved.pendingPlanVersionId, nextPlan.id);
            assert.deepEqual(reserved.pendingPlanChangeAt, renewalTime);
          },
        );
        const renewalUpdateId = `evt_${randomUUID().replaceAll("-", "")}`;
        webhookEventIds.push(renewalUpdateId);
        await processRazorpayWebhook(
          renewalUpdateId,
          subscriptionWebhookBody(
            "subscription.updated",
            providerSubscriptionA,
            "active",
            renewalTime,
            undefined,
            undefined,
            nextPlan.providerPlanId,
          ),
        );
        const beforeRenewalCharge =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(beforeRenewalCharge.planVersionId, billingPlan.id);
        assert.equal(beforeRenewalCharge.pendingPlanVersionId, nextPlan.id);

        const renewalChargeId = `evt_${randomUUID().replaceAll("-", "")}`;
        webhookEventIds.push(renewalChargeId);
        await processRazorpayWebhook(
          renewalChargeId,
          subscriptionWebhookBody(
            "subscription.charged",
            providerSubscriptionA,
            "active",
            renewalTime,
            {
              id: `pay_${randomUUID().replaceAll("-", "")}`,
              status: "captured",
              amount: 75000,
            },
            undefined,
            nextPlan.providerPlanId,
          ),
        );
        const afterRenewalCharge =
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          });
        assert.equal(afterRenewalCharge.planVersionId, nextPlan.id);
        assert.equal(afterRenewalCharge.pendingPlanVersionId, null);
        assert.equal(afterRenewalCharge.pendingPlanChangeAt, null);

        // A new event ID can replay a capture from the previous plan.
        // Keep its original receipt and leave the new plan untouched.
        const replayId = `evt_${randomUUID().replaceAll("-", "")}`;
        webhookEventIds.push(replayId);
        assert.equal(
          await processRazorpayWebhook(replayId, chargeBody),
          "processed",
        );
        assert.deepEqual(
          await freshReader.clinicSubscription.findUniqueOrThrow({
            where: { id: subscriptionA.id },
          }),
          afterRenewalCharge,
        );

        // Terminal cancellation and capture may share the provider timestamp.
        const cancellationTime = renewalTime;
        const cancellationOffset = +cancellationTime - +trialStartedAt;
        await submit("subscription.cancelled", "cancelled", cancellationOffset);
        await submit(
          "subscription.activated",
          "active",
          cancellationOffset - 1_500,
        );
        await submit(
          "subscription.activated",
          "active",
          cancellationOffset + 1_000,
        );

        const ownerA = {
          clinicId: clinicAId,
          userId: userAId,
          role: "OWNER",
        } as const;
        const ownerB = {
          clinicId: clinicBId,
          userId: userBId,
          role: "OWNER",
        } as const;
        await assert.rejects(
          getClinicBillingPortalData({ ...ownerA, role: "STAFF" }),
          { name: "ClinicRoleDeniedError" },
        );
        assert.equal(
          await getClinicBillingPortalData({ ...ownerA, clinicId: clinicBId }),
          null,
        );
        const finalA = await getClinicBillingPortalData(ownerA);
        const finalB = await getClinicBillingPortalData(ownerB);
        assert.ok(finalA);
        assert.ok(finalB);
        assert.equal(finalA.id, subscriptionA.id);
        assert.equal(finalA.status, BillingSubscriptionStatus.CANCELLED);
        assert.ok(await getClinicPatient(clinicAId, patientA.id));
        assert.equal(finalA.payments.length, 3);
        assert.equal(
          finalA.payments.filter(
            (payment) => payment.status === BillingPaymentStatus.SUCCEEDED,
          ).length,
          3,
        );
        assert.equal(
          finalA.payments.some(
            (payment) => payment.id === preservedClinicBPayment.id,
          ),
          false,
        );
        assert.equal(finalB.id, subscriptionB.id);
        assert.equal(finalB.payments.length, 1);
        assert.equal(finalB.payments[0].id, preservedClinicBPayment.id);
        assert.equal("providerPaymentId" in finalB.payments[0], false);
        assert.equal("failureCode" in finalB.payments[0], false);
        assert.equal(finalB.status, BillingSubscriptionStatus.CHECKOUT_PENDING);
        const {
          data: clinicBVisibleSubscription,
          error: clinicBSubscriptionReadError,
        } = await supabaseB
          .from("clinic_subscriptions")
          .select("id")
          .eq("id", subscriptionA.id);
        assert.equal(clinicBVisibleSubscription, null);
        assert.ok(
          clinicBSubscriptionReadError,
          "Authenticated Data API clients must not read billing subscriptions.",
        );
        const { data: clinicBVisiblePayment, error: clinicBPaymentReadError } =
          await supabaseB
            .from("billing_payments")
            .select("id")
            .eq("clinicId", clinicAId);
        assert.equal(clinicBVisiblePayment, null);
        assert.ok(
          clinicBPaymentReadError,
          "Authenticated Data API clients must not read billing payments.",
        );
        const {
          data: clinicBOwnSubscription,
          error: clinicBOwnSubscriptionError,
        } = await supabaseB
          .from("clinic_subscriptions")
          .select("id")
          .eq("id", subscriptionB.id);
        assert.equal(clinicBOwnSubscription, null);
        assert.ok(
          clinicBOwnSubscriptionError,
          "Even clinic owners must use the server-side billing repository instead of the Data API.",
        );

        const { data: clinicAVisiblePlan, error: clinicAPlanReadError } =
          await supabaseA
            .from("billing_plan_versions")
            .select("id, code, availableForSale")
            .eq("id", billingPlan.id);
        assert.equal(clinicAVisiblePlan, null);
        assert.ok(
          clinicAPlanReadError,
          "Authenticated clients must not read the server-managed billing catalogue through the Data API.",
        );
        const { data: clinicBVisiblePlan, error: clinicBPlanReadError } =
          await supabaseB
            .from("billing_plan_versions")
            .select("id")
            .eq("id", billingPlan.id);
        assert.equal(clinicBVisiblePlan, null);
        assert.ok(
          clinicBPlanReadError,
          "The shared billing catalogue must remain server-side and unavailable through the Data API.",
        );

        const { data: browserUpdatedPlan, error: browserPlanUpdateError } =
          await supabaseB
            .from("billing_plan_versions")
            .update({ amountMinor: 1, availableForSale: false })
            .eq("id", billingPlan.id)
            .select("id");
        assert.ok(
          browserPlanUpdateError || !browserUpdatedPlan?.length,
          "Authenticated clinic users must not alter server-managed billing plans.",
        );
        const { data: browserDeletedPlan, error: browserPlanDeleteError } =
          await supabaseB
            .from("billing_plan_versions")
            .delete()
            .eq("id", billingPlan.id)
            .select("id");
        assert.ok(
          browserPlanDeleteError || !browserDeletedPlan?.length,
          "Authenticated clinic users must not delete server-managed billing plans.",
        );
        const { data: browserInsertedPlan, error: browserPlanInsertError } =
          await supabaseB
            .from("billing_plan_versions")
            .insert({
              code: `browser-${randomUUID()}`,
              version: 1,
              displayName: "Browser-created plan",
              currency: "INR",
              amountMinor: 1,
              interval: "MONTH",
              intervalCount: 1,
              totalBillingCycles: 1,
              trialDays: 0,
              graceDays: 0,
              entitlements: { maxPatients: 1 },
              availableForSale: true,
            })
            .select("id");
        assert.ok(
          browserPlanInsertError || !browserInsertedPlan?.length,
          "Authenticated clinic users must not create server-managed billing plans.",
        );
        const preservedBillingPlan =
          await freshReader.billingPlanVersion.findUniqueOrThrow({
            where: { id: billingPlan.id },
          });
        assert.equal(preservedBillingPlan.amountMinor, 50000);
        assert.equal(preservedBillingPlan.availableForSale, true);

        const {
          data: browserUpdatedSubscription,
          error: browserSubscriptionUpdateError,
        } = await supabaseB
          .from("clinic_subscriptions")
          .update({ status: "CANCELLED" })
          .eq("id", subscriptionB.id)
          .select("id");
        assert.ok(
          browserSubscriptionUpdateError || !browserUpdatedSubscription?.length,
          "Authenticated clinic owners must not mutate server-managed subscription state.",
        );

        const {
          data: browserDeletedSubscription,
          error: browserSubscriptionDeleteError,
        } = await supabaseB
          .from("clinic_subscriptions")
          .delete()
          .eq("id", subscriptionB.id)
          .select("id");
        assert.ok(
          browserSubscriptionDeleteError || !browserDeletedSubscription?.length,
          "Authenticated clinic owners must not delete server-managed subscriptions.",
        );

        const {
          data: browserInsertedSubscription,
          error: browserSubscriptionInsertError,
        } = await supabaseB
          .from("clinic_subscriptions")
          .insert({
            clinicId: clinicBId,
            planVersionId: billingPlan.id,
            status: "CHECKOUT_PENDING",
          })
          .select("id");
        assert.ok(
          browserSubscriptionInsertError ||
            !browserInsertedSubscription?.length,
          "Authenticated clinic owners must not create server-managed subscriptions.",
        );

        const { data: clinicBOwnPayment, error: clinicBOwnPaymentError } =
          await supabaseB
            .from("billing_payments")
            .select("id")
            .eq("clinicId", clinicBId);
        assert.equal(clinicBOwnPayment, null);
        assert.ok(
          clinicBOwnPaymentError,
          "Authenticated clients must not read billing payments through the Data API, including their own clinic's records.",
        );

        const {
          data: browserUpdatedOwnPayment,
          error: browserPaymentUpdateError,
        } = await supabaseB
          .from("billing_payments")
          .update({ amountMinor: 1, status: "FAILED" })
          .eq("id", preservedClinicBPayment.id)
          .select("id");
        assert.ok(
          browserPaymentUpdateError || !browserUpdatedOwnPayment?.length,
          "Authenticated clinic users must not mutate server-managed billing payments.",
        );

        const {
          data: browserDeletedOwnPayment,
          error: browserPaymentDeleteError,
        } = await supabaseB
          .from("billing_payments")
          .delete()
          .eq("id", preservedClinicBPayment.id)
          .select("id");
        assert.ok(
          browserPaymentDeleteError || !browserDeletedOwnPayment?.length,
          "Authenticated clinic users must not delete server-managed billing payments.",
        );

        const {
          data: browserInsertedPayment,
          error: browserPaymentInsertError,
        } = await supabaseB
          .from("billing_payments")
          .insert({
            clinicId: clinicBId,
            subscriptionId: subscriptionB.id,
            providerPaymentId: `pay_${randomUUID().replaceAll("-", "")}`,
            amountMinor: 1,
            currency: "INR",
            status: "SUCCEEDED",
          })
          .select("id");
        assert.ok(
          browserPaymentInsertError || !browserInsertedPayment?.length,
          "Authenticated clinic users must not create server-managed billing payments.",
        );

        const preservedBrowserPayment =
          await freshReader.billingPayment.findUniqueOrThrow({
            where: { providerPaymentId: paymentForB },
          });
        assert.equal(preservedBrowserPayment.amountMinor, 50000);
        assert.equal(
          preservedBrowserPayment.status,
          BillingPaymentStatus.SUCCEEDED,
        );

        const {
          data: browserVisibleWebhookEvent,
          error: browserWebhookReadError,
        } = await supabaseB
          .from("billing_webhook_events")
          .select("providerEventId")
          .eq("providerEventId", reusedPaymentEventId);
        assert.ok(
          browserWebhookReadError || !browserVisibleWebhookEvent?.length,
          "Authenticated clinic users must not read private billing webhook events.",
        );

        const {
          data: browserUpdatedWebhookEvent,
          error: browserWebhookUpdateError,
        } = await supabaseB
          .from("billing_webhook_events")
          .update({ lastError: "browser-tampering-attempt" })
          .eq("providerEventId", reusedPaymentEventId)
          .select("providerEventId");
        assert.ok(
          browserWebhookUpdateError || !browserUpdatedWebhookEvent?.length,
          "Authenticated clinic users must not update private billing webhook events.",
        );

        const {
          data: browserDeletedWebhookEvent,
          error: browserWebhookDeleteError,
        } = await supabaseB
          .from("billing_webhook_events")
          .delete()
          .eq("providerEventId", reusedPaymentEventId)
          .select("providerEventId");
        assert.ok(
          browserWebhookDeleteError || !browserDeletedWebhookEvent?.length,
          "Authenticated clinic users must not delete private billing webhook events.",
        );

        const {
          data: browserInsertedWebhookEvent,
          error: browserWebhookInsertError,
        } = await supabaseB
          .from("billing_webhook_events")
          .insert({
            providerEventId: `evt_${randomUUID().replaceAll("-", "")}`,
            eventType: "subscription.browser_attempt",
            eventCreatedAt: trialStartedAt.toISOString(),
            payload: { source: "authenticated-browser" },
          })
          .select("providerEventId");
        assert.ok(
          browserWebhookInsertError || !browserInsertedWebhookEvent?.length,
          "Authenticated clinic users must not insert private billing webhook events.",
        );

        const preservedWebhookEvent =
          await freshReader.billingWebhookEvent.findUniqueOrThrow({
            where: { providerEventId: reusedPaymentEventId },
          });
        assert.equal(preservedWebhookEvent.status, "FAILED");
        assert.equal(
          preservedWebhookEvent.lastError,
          rejectedWebhookEvent.lastError,
        );
        assert.ok(graceUntil);
        assert.ok(cancellationTime > trialStartedAt);

        const crossClinicMembership =
          await freshReader.clinicMembership.findUnique({
            where: {
              userId_clinicId: { userId: userBId, clinicId: clinicBId },
            },
          });
        assert.throws(
          () =>
            authorizeClinicMembership(
              userAId,
              clinicBId,
              crossClinicMembership,
            ),
          ClinicAccessDeniedError,
        );
      } finally {
        if (capTestAppointmentId) {
          await prisma.appointment.deleteMany({
            where: { id: capTestAppointmentId, clinicId: clinicAId },
          });
        }
        await prisma.billingWebhookEvent.deleteMany({
          where: { providerEventId: { in: webhookEventIds } },
        });
        await prisma.clinicSubscription.deleteMany({
          where: { id: { in: [subscriptionA.id, subscriptionB.id] } },
        });
        await prisma.billingPlanVersion.deleteMany({
          where: { id: { in: [billingPlan.id, nextPlan.id] } },
        });
        for (const clinicId of [clinicAId, clinicBId]) {
          const planVersionId = fixturePlanVersionIds.get(clinicId);
          assert.ok(planVersionId);
          await createEntitledFixtureSubscription(clinicId, planVersionId);
        }
      }
    },
  );

  await t.test(
    "patients persist, reject invalid/duplicate records and isolate clinics",
    async () => {
      assert.equal(
        patientInputSchema.safeParse({
          fullName: "A",
          phoneNumber: "not-a-phone",
          whatsappOptIn: false,
          notes: "",
        }).success,
        false,
      );
      await assert.rejects(
        createClinicPatient(clinicAId, patientInput),
        (error: unknown) =>
          error instanceof Error && "code" in error && error.code === "P2002",
      );

      const patientB = await createClinicPatient(
        clinicBId,
        patientInputSchema.parse({
          fullName: `${marker} Patient B`,
          phoneNumber: syntheticPhone(),
          whatsappOptIn: false,
          notes: "",
        }),
      );
      assert.equal(await getClinicPatient(clinicAId, patientB.id), null);
      assert.equal(
        await updateClinicPatient(clinicAId, patientB.id, patientInput),
        false,
        "Clinic A cannot update a patient owned by clinic B.",
      );
      assert.equal(
        await deleteClinicPatient(clinicAId, patientB.id),
        false,
        "Clinic A cannot delete a patient owned by clinic B.",
      );
      assert.ok(
        await freshReader.patient.findFirst({
          where: { id: patientB.id, clinicId: clinicBId },
          select: { id: true },
        }),
        "A denied cross-clinic delete must leave the clinic B patient intact.",
      );
      await assert.rejects(
        createClinicTreatmentPlan(clinicAId, patientB.id, planInput),
        TreatmentPatientNotFoundError,
      );
      const membershipForA = await freshReader.clinicMembership.findUnique({
        where: {
          userId_clinicId: { userId: userAId, clinicId: clinicAId },
        },
      });
      assert.equal(
        authorizeClinicMembership(userAId, clinicAId, membershipForA).clinicId,
        clinicAId,
      );
      const noCrossClinicMembership =
        await freshReader.clinicMembership.findUnique({
          where: {
            userId_clinicId: { userId: userAId, clinicId: clinicBId },
          },
        });
      assert.throws(
        () =>
          authorizeClinicMembership(
            userAId,
            clinicBId,
            noCrossClinicMembership,
          ),
        ClinicAccessDeniedError,
      );

      const { data: visibleToA, error: readErrorA } = await supabaseA
        .from("patients")
        .select("id")
        .eq("id", patientA.id);
      assert.ok(readErrorA || !visibleToA?.length);
      const { data: visibleToB, error: readErrorB } = await supabaseB
        .from("patients")
        .select("id")
        .eq("id", patientA.id);
      assert.ok(readErrorB || !visibleToB?.length);

      const unauthorizedPhone = syntheticPhone();
      const { error: directInsertError } = await supabaseB
        .from("patients")
        .insert({
          clinicId: clinicAId,
          fullName: `${marker} Unauthorized`,
          phoneNumber: unauthorizedPhone,
          normalizedPhone: unauthorizedPhone,
          whatsappOptIn: false,
        });
      assert.ok(
        directInsertError,
        "Authenticated browser writes must be denied by RLS.",
      );
      const { data: unauthorizedUpdate, error: unauthorizedUpdateError } =
        await supabaseB
          .from("patients")
          .update({ fullName: `${marker} Unauthorized update` })
          .eq("id", patientA.id)
          .select("id");
      assert.ok(
        unauthorizedUpdateError || !unauthorizedUpdate?.length,
        "A different clinic's authenticated browser session must not update this patient.",
      );

      const { data: unauthorizedDelete, error: unauthorizedDeleteError } =
        await supabaseB
          .from("patients")
          .delete()
          .eq("id", patientA.id)
          .select("id");
      assert.ok(
        unauthorizedDeleteError || !unauthorizedDelete?.length,
        "A different clinic's authenticated browser session must not delete this patient.",
      );

      const patientAAfterDeniedWrites = await freshReader.patient.findFirst({
        where: { id: patientA.id, clinicId: clinicAId },
        select: { id: true, fullName: true },
      });
      assert.ok(patientAAfterDeniedWrites);
      assert.equal(
        patientAAfterDeniedWrites.fullName,
        patientInput.fullName,
        "Denied cross-clinic browser writes must leave the owner clinic's patient unchanged.",
      );
    },
  );

  const plan = await createClinicTreatmentPlan(
    clinicAId,
    patientA.id,
    planInput,
  );
  const persistedPlan = await freshReader.treatmentPlan.findFirst({
    where: { id: plan.id, clinicId: clinicAId },
    include: { visits: { orderBy: { visitNumber: "asc" } } },
  });
  assert.ok(persistedPlan);
  assert.equal(persistedPlan.visits.length, 2);

  await t.test(
    "odontogram entries remain clinic-scoped and corrections preserve history",
    async () => {
      const originalInput = odontogramEntrySchema.parse({
        toothNumber: "16",
        dentition: OdontogramDentition.PERMANENT,
        entryType: OdontogramEntryType.FINDING,
        finding: OdontogramFinding.DECAYED,
        treatmentName: "",
        treatmentStatus: "",
        surfaces: [OdontogramSurface.OCCLUSAL],
        notes: "Synthetic odontogram entry.",
        treatmentPlanId: plan.id,
        supersedesEntryId: "",
      });
      const original = await createPatientOdontogramEntry(
        clinicAId,
        patientA.id,
        userAId,
        originalInput,
      );
      await assert.rejects(
        createPatientOdontogramEntry(
          clinicAId,
          patientA.id,
          userAId,
          odontogramEntrySchema.parse({
            ...originalInput,
            entryType: OdontogramEntryType.TREATMENT,
            finding: "",
            treatmentName: "Root canal",
            treatmentStatus: OdontogramTreatmentStatus.PLANNED,
            supersedesEntryId: original.id,
          }),
        ),
        OdontogramCorrectionNotFoundError,
      );
      const correctionInput = odontogramEntrySchema.parse({
        ...originalInput,
        finding: OdontogramFinding.RESTORED,
        surfaces: [],
        notes: "Synthetic correction; original finding retained.",
        treatmentPlanId: "",
        supersedesEntryId: original.id,
      });
      const correction = await createPatientOdontogramEntry(
        clinicAId,
        patientA.id,
        userAId,
        correctionInput,
      );

      const persistedOriginal =
        await freshReader.odontogramEntry.findFirstOrThrow({
          where: {
            id: original.id,
            clinicId: clinicAId,
            patientId: patientA.id,
          },
          include: { supersededBy: true },
        });
      const persistedCorrection =
        await freshReader.odontogramEntry.findFirstOrThrow({
          where: {
            id: correction.id,
            clinicId: clinicAId,
            patientId: patientA.id,
          },
        });
      assert.equal(persistedOriginal.finding, OdontogramFinding.DECAYED);
      assert.equal(persistedOriginal.supersededBy?.id, correction.id);
      assert.equal(persistedCorrection.supersedesEntryId, original.id);
      await assert.rejects(
        createPatientOdontogramEntry(
          clinicAId,
          patientA.id,
          userAId,
          correctionInput,
        ),
        OdontogramCorrectionNotFoundError,
      );
      assert.equal(await deleteClinicPatient(clinicAId, patientA.id), false);
      assert.ok(
        await freshReader.patient.findFirst({
          where: { id: patientA.id, clinicId: clinicAId },
          select: { id: true },
        }),
      );

      await assert.rejects(
        createPatientOdontogramEntry(
          clinicBId,
          patientA.id,
          userBId,
          originalInput,
        ),
        OdontogramPatientNotFoundError,
      );

      const {
        data: crossClinicOdontogramRead,
        error: crossClinicOdontogramReadError,
      } = await supabaseB
        .from("odontogram_entries")
        .select("id, toothNumber, finding, notes")
        .eq("id", original.id);
      assertSupabaseReadIsolated(
        crossClinicOdontogramReadError,
        crossClinicOdontogramRead,
        "Clinic B must not read odontogram entries for Clinic A patients.",
      );

      const { data: browserVisible, error: browserReadError } = await supabaseA
        .from("odontogram_entries")
        .select("id")
        .eq("id", original.id);
      assert.ok(browserReadError || !browserVisible?.length);

      const { error: browserWriteError } = await supabaseA
        .from("odontogram_entries")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          createdByUserId: userAId,
          toothNumber: 16,
          dentition: OdontogramDentition.PERMANENT,
          entryType: OdontogramEntryType.FINDING,
          finding: OdontogramFinding.HEALTHY,
          surfaces: [],
        });
      assert.ok(
        browserWriteError,
        "Authenticated browser writes to clinical chart data must be denied.",
      );

      const odontogramCountBeforeCrossClinicInsert =
        await freshReader.odontogramEntry.count({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
          },
        });
      const {
        data: crossClinicOdontogramInsert,
        error: crossClinicOdontogramInsertError,
      } = await supabaseB
        .from("odontogram_entries")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          createdByUserId: userAId,
          toothNumber: 17,
          dentition: OdontogramDentition.PERMANENT,
          entryType: OdontogramEntryType.FINDING,
          finding: OdontogramFinding.DECAYED,
          surfaces: [OdontogramSurface.OCCLUSAL],
          notes: "Cross-clinic browser insert must be denied.",
        })
        .select("id");
      assert.ok(
        crossClinicOdontogramInsertError ||
          !crossClinicOdontogramInsert?.length,
        "Clinic B must not insert odontogram entries into Clinic A.",
      );
      assert.equal(
        await freshReader.odontogramEntry.count({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
          },
        }),
        odontogramCountBeforeCrossClinicInsert,
        "A cross-clinic browser insert must not change Clinic A's chart.",
      );

      const recordInput = dentalClinicalRecordInputSchema.parse({
        chiefComplaints: "Pain on biting in the upper right quadrant.",
        clinicalExamination:
          "Tenderness localised to tooth 16 with shallow occlusal caries.",
        medicalHistory: "No significant systemic concerns.",
        findings: [
          {
            toothNumber: 16,
            dentition: OdontogramDentition.PERMANENT,
            toothFindingLabel: "Caries",
            summary: "Occlusal surface caries with localized tenderness.",
            surfaces: [OdontogramSurface.OCCLUSAL],
            notes: "The lesion is limited to the occlusal surface.",
            relatedOdontogramEntryId: original.id,
          },
        ],
      });
      const record = await createDentalClinicalRecord(
        clinicAId,
        patientA.id,
        userAId,
        recordInput,
      );
      const persistedRecord =
        await freshReader.dentalClinicalRecord.findFirstOrThrow({
          where: {
            id: record.id,
            clinicId: clinicAId,
            patientId: patientA.id,
          },
          include: { findings: true, audits: true },
        });
      assert.equal(
        persistedRecord.chiefComplaints,
        recordInput.chiefComplaints,
      );
      assert.equal(persistedRecord.findings[0]?.toothNumber, 16);
      assert.equal(persistedRecord.audits.length, 1);

      const clinicalRecordCountBeforeCrossClinicInsert =
        await freshReader.dentalClinicalRecord.count({
          where: { clinicId: clinicAId, patientId: patientA.id },
        });
      const {
        data: crossClinicClinicalRecordInsert,
        error: crossClinicClinicalRecordInsertError,
      } = await supabaseB
        .from("dental_clinical_records")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          createdByUserId: userAId,
          chiefComplaints: "Unauthorized cross-clinic clinical record",
          clinicalNotes: "This browser insert must be denied.",
        })
        .select("id");
      assert.ok(
        crossClinicClinicalRecordInsertError ||
          !crossClinicClinicalRecordInsert?.length,
        "Clinic B must not insert clinical records into Clinic A.",
      );
      assert.equal(
        await freshReader.dentalClinicalRecord.count({
          where: { clinicId: clinicAId, patientId: patientA.id },
        }),
        clinicalRecordCountBeforeCrossClinicInsert,
        "A cross-clinic browser insert must not add a clinical record to Clinic A.",
      );

      const {
        data: crossClinicAuditInsert,
        error: crossClinicAuditInsertError,
      } = await supabaseB
        .from("dental_clinical_record_audits")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          recordId: record.id,
          action: "RECOMMENDATION",
          changedByUserId: userAId,
          note: "Unauthorized cross-clinic audit insertion",
        })
        .select("id");
      assert.ok(
        crossClinicAuditInsertError || !crossClinicAuditInsert?.length,
        "A different clinic's authenticated browser session must not insert an audit entry for this clinical record.",
      );

      const auditCountAfterDeniedInsert =
        await freshReader.dentalClinicalRecordAudit.count({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            recordId: record.id,
          },
        });
      assert.equal(
        auditCountAfterDeniedInsert,
        1,
        "Denied cross-clinic browser inserts must not add clinical audit entries.",
      );

      const originalClinicalRecordAudit =
        await freshReader.dentalClinicalRecordAudit.findFirstOrThrow({
          where: {
            clinicId: clinicAId,
            patientId: patientA.id,
            recordId: record.id,
          },
          select: { id: true },
        });
      const {
        data: crossClinicClinicalAuditRead,
        error: crossClinicClinicalAuditReadError,
      } = await supabaseB
        .from("dental_clinical_record_audits")
        .select("id, action, note")
        .eq("id", originalClinicalRecordAudit.id);
      assertSupabaseReadIsolated(
        crossClinicClinicalAuditReadError,
        crossClinicClinicalAuditRead,
        "Clinic B must not read clinical audit entries for Clinic A patients.",
      );

      const {
        data: crossClinicRecordUpdate,
        error: crossClinicRecordUpdateError,
      } = await supabaseB
        .from("dental_clinical_records")
        .update({
          chiefComplaints: "Unauthorized cross-clinic clinical update",
        })
        .eq("id", record.id)
        .select("id");
      assert.ok(
        crossClinicRecordUpdateError || !crossClinicRecordUpdate?.length,
        "A different clinic's authenticated browser session must not update this clinical record.",
      );

      const {
        data: crossClinicRecordDelete,
        error: crossClinicRecordDeleteError,
      } = await supabaseB
        .from("dental_clinical_records")
        .delete()
        .eq("id", record.id)
        .select("id");
      assert.ok(
        crossClinicRecordDeleteError || !crossClinicRecordDelete?.length,
        "A different clinic's authenticated browser session must not delete this clinical record.",
      );

      const {
        data: crossClinicClinicalRecordRead,
        error: crossClinicClinicalRecordReadError,
      } = await supabaseB
        .from("dental_clinical_records")
        .select("id, chiefComplaints, clinicalExamination")
        .eq("id", record.id);
      assertSupabaseReadIsolated(
        crossClinicClinicalRecordReadError,
        crossClinicClinicalRecordRead,
        "Clinic B must not read clinical records for Clinic A patients.",
      );

      const clinicalRecordAfterDeniedWrites =
        await freshReader.dentalClinicalRecord.findFirst({
          where: { id: record.id, clinicId: clinicAId, patientId: patientA.id },
          select: { id: true, chiefComplaints: true },
        });
      assert.ok(clinicalRecordAfterDeniedWrites);
      assert.equal(
        clinicalRecordAfterDeniedWrites.chiefComplaints,
        recordInput.chiefComplaints,
        "Denied cross-clinic browser writes must leave the clinical record unchanged.",
      );

      const recordFinding = persistedRecord.findings[0];
      assert.ok(recordFinding, "The clinical record must include a finding.");

      const {
        data: crossClinicFindingUpdate,
        error: crossClinicFindingUpdateError,
      } = await supabaseB
        .from("dental_clinical_record_findings")
        .update({ notes: "Unauthorized cross-clinic finding update" })
        .eq("id", recordFinding.id)
        .select("id");
      assert.ok(
        crossClinicFindingUpdateError || !crossClinicFindingUpdate?.length,
        "A different clinic's authenticated browser session must not update this clinical finding.",
      );

      const {
        data: crossClinicFindingRead,
        error: crossClinicFindingReadError,
      } = await supabaseB
        .from("dental_clinical_record_findings")
        .select("id, toothNumber, notes")
        .eq("id", recordFinding.id);
      assertSupabaseReadIsolated(
        crossClinicFindingReadError,
        crossClinicFindingRead,
        "Clinic B must not read clinical findings for Clinic A patients.",
      );

      const {
        data: crossClinicFindingDelete,
        error: crossClinicFindingDeleteError,
      } = await supabaseB
        .from("dental_clinical_record_findings")
        .delete()
        .eq("id", recordFinding.id)
        .select("id");
      assert.ok(
        crossClinicFindingDeleteError || !crossClinicFindingDelete?.length,
        "A different clinic's authenticated browser session must not delete this clinical finding.",
      );

      const clinicalFindingAfterDeniedWrites =
        await freshReader.dentalClinicalRecordFinding.findFirst({
          where: {
            id: recordFinding.id,
            clinicId: clinicAId,
            patientId: patientA.id,
            recordId: record.id,
          },
          select: { id: true, notes: true },
        });
      assert.ok(clinicalFindingAfterDeniedWrites);
      assert.equal(
        clinicalFindingAfterDeniedWrites.notes,
        recordFinding.notes,
        "Denied cross-clinic browser writes must leave the clinical finding unchanged.",
      );

      await assert.rejects(
        createDentalClinicalRecord(
          clinicBId,
          patientA.id,
          userBId,
          recordInput,
        ),
        DentalClinicalRecordPatientNotFoundError,
      );
    },
  );

  await t.test(
    "appointments persist, link only same-clinic visits, enforce conflicts and update reports",
    async () => {
      const appointmentDate = getClinicToday();
      const dentist = await prisma.clinicDentist.create({
        data: { clinicId: clinicAId, name: `${marker} Dentist` },
        select: { id: true },
      });
      const chair = await prisma.treatmentChair.create({
        data: { clinicId: clinicAId, label: `${marker} Chair` },
        select: { id: true },
      });
      const crossClinicDentist = await prisma.clinicDentist.create({
        data: { clinicId: clinicBId, name: `${marker} Clinic B Dentist` },
        select: { id: true },
      });
      const crossClinicChair = await prisma.treatmentChair.create({
        data: { clinicId: clinicBId, label: `${marker} Clinic B Chair` },
        select: { id: true },
      });
      const publicBookingInput = {
        patientName: `${marker} Public booking patient`,
        phoneNumber: syntheticPhone(),
        requestedAt: new Date(Date.now() + 2 * 60 * 60_000),
        dentistId: crossClinicDentist.id,
        chairId: crossClinicChair.id,
        notes: null,
      };
      const validPublicBookingInput = {
        ...publicBookingInput,
        dentistId: dentist.id,
        chairId: chair.id,
      };
      await prisma.clinic.update({
        where: { id: clinicAId },
        data: { publicBookingEnabled: true },
      });
      try {
        const clinic = await prisma.clinic.findUniqueOrThrow({
          where: { id: clinicAId },
          select: { publicBookingSlug: true },
        });
        assert.ok(clinic.publicBookingSlug);
        assert.ok(await getPublicBookingClinic(clinic.publicBookingSlug));
        const previousAccess = await readClinicAccessState(
          freshReader,
          clinicAId,
        );
        await prisma.clinicAccessTransition.create({
          data: {
            clinicId: clinicAId,
            actorUserId: userAId,
            version: previousAccess.version + 1,
            fromSuspended: previousAccess.suspended,
            toSuspended: true,
            reason: "POLICY",
          },
        });
        try {
          assert.equal(
            await getPublicBookingClinic(clinic.publicBookingSlug),
            null,
            "Suspended clinics must not be listed on public booking pages.",
          );
          await assert.rejects(
            createPublicAppointmentRequest(clinicAId, validPublicBookingInput),
            ClinicAccessSuspendedError,
          );
          assert.equal(
            await freshReader.appointmentRequest.count({
              where: {
                clinicId: clinicAId,
                phoneNumber: publicBookingInput.phoneNumber,
              },
            }),
            0,
            "Suspended public booking must not create a request.",
          );
        } finally {
          await prisma.clinicAccessTransition.create({
            data: {
              clinicId: clinicAId,
              actorUserId: userAId,
              version: previousAccess.version + 2,
              fromSuspended: true,
              toSuspended: false,
              reason: "RESOLVED",
            },
          });
        }
        assert.ok(await getPublicBookingClinic(clinic.publicBookingSlug));
      } finally {
        await prisma.clinic.update({
          where: { id: clinicAId },
          data: { publicBookingEnabled: false },
        });
      }
      await assert.rejects(
        createPublicAppointmentRequest(clinicAId, publicBookingInput),
        AppointmentResourceNotFoundError,
      );
      await assert.rejects(
        createPublicAppointmentRequest(clinicAId, {
          ...publicBookingInput,
          dentistId: dentist.id,
        }),
        AppointmentResourceNotFoundError,
      );
      assert.equal(
        await freshReader.appointmentRequest.count({
          where: {
            clinicId: clinicAId,
            phoneNumber: publicBookingInput.phoneNumber,
          },
        }),
        0,
        "Rejected cross-clinic public booking resources must not create a request.",
      );
      const appointmentInput = createAppointmentSchema.parse({
        patientId: patientA.id,
        treatmentVisitId: persistedPlan.visits[0].id,
        date: appointmentDate,
        time: "23:00",
        durationMinutes: 30,
        dentistId: dentist.id,
        chairId: chair.id,
        type: "Synthetic appointment",
        notes: "Synthetic appointment record.",
      });
      const appointment = await createClinicAppointment(
        clinicAId,
        appointmentInput,
      );
      const activeBookingIndex = await freshReader.$queryRaw<
        Array<{ indexname: string; indexdef: string }>
      >`
        SELECT indexname, indexdef
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname = 'appointments_one_active_per_treatment_visit'
      `;
      assert.equal(activeBookingIndex.length, 1);
      assert.match(activeBookingIndex[0].indexdef, /UNIQUE INDEX/i);
      assert.match(activeBookingIndex[0].indexdef, /WHERE/i);

      const persistedAppointment =
        await freshReader.appointment.findFirstOrThrow({
          where: { id: appointment.id, clinicId: clinicAId },
          include: { patient: true, treatmentVisit: true },
        });
      assert.equal(persistedAppointment.patientId, patientA.id);
      assert.equal(
        persistedAppointment.treatmentVisitId,
        persistedPlan.visits[0].id,
      );
      assert.equal(
        await listClinicAppointments(clinicBId, appointmentDate).then((rows) =>
          rows.some((row) => row.id === appointment.id),
        ),
        false,
      );
      assert.equal(
        await countClinicAppointments(clinicAId, appointmentDate),
        1,
      );
      await assert.rejects(
        createClinicAppointment(clinicAId, {
          ...appointmentInput,
          time: "21:00",
        }),
        AppointmentVisitAlreadyScheduledError,
      );

      const crossClinicPatient = await createClinicPatient(
        clinicBId,
        patientInputSchema.parse({
          fullName: `${marker} Cross-clinic appointment patient`,
          phoneNumber: syntheticPhone(),
          whatsappOptIn: false,
          notes: "",
        }),
      );
      await assert.rejects(
        createClinicAppointment(clinicAId, {
          ...appointmentInput,
          patientId: crossClinicPatient.id,
        }),
        AppointmentPatientNotFoundError,
      );
      await assert.rejects(
        createClinicAppointment(clinicAId, {
          ...appointmentInput,
          treatmentVisitId: randomUUID(),
        }),
        AppointmentVisitNotFoundError,
      );
      const crossClinicPlan = await createClinicTreatmentPlan(
        clinicBId,
        crossClinicPatient.id,
        planInput,
      );
      const crossClinicPlanWithVisits =
        await freshReader.treatmentPlan.findFirstOrThrow({
          where: { id: crossClinicPlan.id, clinicId: clinicBId },
          include: { visits: { orderBy: { visitNumber: "asc" } } },
        });
      await assert.rejects(
        createClinicAppointment(clinicAId, {
          ...appointmentInput,
          treatmentVisitId: crossClinicPlanWithVisits.visits[0].id,
        }),
        AppointmentVisitNotFoundError,
      );
      await assert.rejects(
        createClinicAppointment(clinicAId, {
          ...appointmentInput,
          treatmentVisitId: null,
          time: "23:15",
        }),
        AppointmentConflictError,
      );

      const concurrentBookingInputs = [
        {
          ...appointmentInput,
          treatmentVisitId: persistedPlan.visits[1].id,
          time: "19:00",
          dentistName: `${marker} Concurrent dentist A`,
          chairLabel: `${marker} Concurrent chair A`,
        },
        {
          ...appointmentInput,
          treatmentVisitId: persistedPlan.visits[1].id,
          time: "19:00",
          dentistName: `${marker} Concurrent dentist B`,
          chairLabel: `${marker} Concurrent chair B`,
        },
      ];
      const concurrentBookings = await Promise.allSettled(
        concurrentBookingInputs.map((input) =>
          prisma.appointment.create({
            data: {
              clinicId: clinicAId,
              patientId: input.patientId,
              treatmentVisitId: input.treatmentVisitId,
              scheduledAt: new Date(`${input.date}T${input.time}:00+05:30`),
              durationMinutes: input.durationMinutes,
              dentistName: input.dentistName,
              chairLabel: input.chairLabel,
              type: input.type,
              notes: input.notes,
            },
            select: { id: true },
          }),
        ),
      );
      assert.equal(
        concurrentBookings.filter((result) => result.status === "fulfilled")
          .length,
        1,
        "Concurrent requests must create only one active booking for a visit.",
      );
      const concurrentBookingFailures = concurrentBookings
        .filter(
          (result): result is PromiseRejectedResult =>
            result.status === "rejected",
        )
        .map(({ reason }) => safePrismaErrorCode(reason));
      assert.deepEqual(
        concurrentBookingFailures,
        ["P2002"],
        "The database index must reject a concurrent duplicate booking.",
      );

      await updateClinicAppointment(clinicAId, appointment.id, {
        ...appointmentInput,
        time: "22:00",
        notes: "Appointment details updated.",
      });
      await updateClinicAppointmentStatus(
        clinicAId,
        appointment.id,
        AppointmentStatus.CONFIRMED,
      );
      assert.equal(
        (
          await freshReader.appointment.findFirstOrThrow({
            where: { id: appointment.id, clinicId: clinicAId },
          })
        ).status,
        AppointmentStatus.CONFIRMED,
      );
      await updateClinicAppointmentStatus(
        clinicAId,
        appointment.id,
        AppointmentStatus.CANCELLED,
      );
      const replacementAppointment = await createClinicAppointment(clinicAId, {
        ...appointmentInput,
        time: "22:00",
      });
      assert.ok(replacementAppointment.id);
      assert.equal(
        (
          await freshReader.treatmentVisit.findFirstOrThrow({
            where: {
              id: persistedPlan.visits[0].id,
              clinicId: clinicAId,
            },
          })
        ).status,
        TreatmentVisitStatus.PENDING,
        "Appointment status changes must not implicitly mutate visit status.",
      );

      const range = getClinicReportDateRange(new Date(), "Asia/Kolkata");
      const metrics = await getClinicReportMetrics(clinicAId, range);
      const otherClinicMetrics = await getClinicReportMetrics(clinicBId, range);
      const clinicBPatientCount = await freshReader.patient.count({
        where: { clinicId: clinicBId },
      });
      const totalPatientCount = await freshReader.patient.count();
      const clinicBPendingTreatmentVisitCount =
        await freshReader.treatmentVisit.count({
          where: {
            clinicId: clinicBId,
            dueDate: {
              gte: new Date(`${range.endDate}T00:00:00.000Z`),
            },
            status: {
              in: [
                TreatmentVisitStatus.PENDING,
                TreatmentVisitStatus.RESCHEDULED,
              ],
            },
            treatmentPlan: {
              is: {
                clinicId: clinicBId,
                status: { not: TreatmentPlanStatus.CANCELLED },
              },
            },
          },
        });
      const allClinicsPendingTreatmentVisitCount =
        await freshReader.treatmentVisit.count({
          where: {
            dueDate: {
              gte: new Date(`${range.endDate}T00:00:00.000Z`),
            },
            status: {
              in: [
                TreatmentVisitStatus.PENDING,
                TreatmentVisitStatus.RESCHEDULED,
              ],
            },
            treatmentPlan: {
              is: {
                status: { not: TreatmentPlanStatus.CANCELLED },
              },
            },
          },
        });

      assert.ok(metrics.appointments >= 1);
      assert.ok(
        clinicBPatientCount < totalPatientCount,
        "The report scope fixture must include patients in another clinic.",
      );
      assert.ok(
        clinicBPendingTreatmentVisitCount <
          allClinicsPendingTreatmentVisitCount,
        "The report scope fixture must include matching visits in another clinic.",
      );
      assert.equal(
        otherClinicMetrics.appointments,
        0,
        "Raw SQL report metrics must not expose appointments from another clinic.",
      );

      assert.deepEqual(
        otherClinicMetrics,
        {
          activePatients: clinicBPatientCount,
          appointments: 0,
          pendingTreatmentVisits: clinicBPendingTreatmentVisitCount,
          overdueTreatmentVisits: 0,
          pendingPreventiveRecalls: 0,
          overduePreventiveRecalls: 0,
          manuallyRecordedWhatsAppMessages: 0,
          confirmedFollowUps: 0,
          completedTreatmentPlans: 0,
        },
        "Every raw SQL report metric must remain isolated to the requested clinic.",
      );

      const expenseCategoryA = `TENANT_A_${randomUUID()}`;
      const expenseCategoryB = `TENANT_B_${randomUUID()}`;
      const expenseDate = new Date();
      await prisma.clinicExpense.createMany({
        data: [
          {
            clinicId: clinicAId,
            recordedByUserId: userAId,
            description: "Synthetic tenant isolation expense A",
            category: expenseCategoryA,
            amount: "321.50",
            expenseDate,
          },
          {
            clinicId: clinicBId,
            recordedByUserId: userBId,
            description: "Synthetic tenant isolation expense B",
            category: expenseCategoryB,
            amount: "987.50",
            expenseDate,
          },
        ],
      });
      const clinicAExpenses = await getClinicExpenseReportSummary(
        clinicAId,
        "Asia/Kolkata",
      );
      const clinicBExpenses = await getClinicExpenseReportSummary(
        clinicBId,
        "Asia/Kolkata",
      );
      assert.ok(
        clinicAExpenses.byCategory.some(
          (item) => item.category === expenseCategoryA && item.amount === 321.5,
        ),
        "Clinic A's expense report must include its own synthetic expense.",
      );
      assert.ok(
        !clinicAExpenses.byCategory.some(
          (item) => item.category === expenseCategoryB,
        ),
        "Clinic A's expense report must not include Clinic B's expense category.",
      );
      assert.ok(
        clinicBExpenses.byCategory.some(
          (item) => item.category === expenseCategoryB && item.amount === 987.5,
        ),
        "Clinic B's expense report must include its own synthetic expense.",
      );
      assert.ok(
        !clinicBExpenses.byCategory.some(
          (item) => item.category === expenseCategoryA,
        ),
        "Clinic B's expense report must not include Clinic A's expense category.",
      );
    },
  );

  await t.test(
    "treatment catalogue, payment, refund and receipt persist in the financial ledger",
    async () => {
      const rowSecurityTables = await freshReader.$queryRaw<
        Array<{ relname: string; relrowsecurity: boolean }>
      >`
        SELECT c.relname, c.relrowsecurity
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN (
            'treatment_catalogue_items',
            'treatment_financial_entries'
          )
        ORDER BY c.relname
      `;
      assert.deepEqual(
        rowSecurityTables,
        [
          {
            relname: "treatment_catalogue_items",
            relrowsecurity: true,
          },
          {
            relname: "treatment_financial_entries",
            relrowsecurity: true,
          },
        ],
        "Treatment finance tables must have row-level security enabled.",
      );

      const catalogueInput = treatmentCatalogueItemSchema.parse({
        name: `${marker} Synthetic treatment`,
        description: "Synthetic integration test catalogue item.",
        defaultPrice: "12000.00",
      });
      const catalogueItem = await saveClinicTreatmentCatalogueItem(
        clinicAId,
        catalogueInput,
      );
      assert.ok(
        (await listClinicTreatmentCatalogue(clinicAId)).some(
          (item) => item.id === catalogueItem.id,
        ),
      );

      for (const supabase of [supabaseA, supabaseB]) {
        const { data, error } = await supabase
          .from("treatment_catalogue_items")
          .select("id")
          .eq("id", catalogueItem.id);
        assert.ok(
          error || !data?.length,
          "Authenticated browser users must not read finance catalogue rows.",
        );
      }
      const { error: catalogueInsertError } = await supabaseB
        .from("treatment_catalogue_items")
        .insert({
          clinicId: clinicAId,
          name: `${marker} Unauthorized catalogue item`,
        });
      assert.ok(
        catalogueInsertError,
        "Authenticated browser users must not write finance catalogue rows.",
      );

      const clinicBCatalogueItem = await saveClinicTreatmentCatalogueItem(
        clinicBId,
        treatmentCatalogueItemSchema.parse({
          name: `${marker} Clinic B treatment`,
          description: "",
          defaultPrice: "500.00",
        }),
      );
      await assert.rejects(
        updateTreatmentPlanFinance(
          clinicAId,
          patientA.id,
          plan.id,
          treatmentPlanFinanceSchema.parse({
            estimatedAmount: "12000.00",
            finalAmount: "10000.00",
            catalogItemId: clinicBCatalogueItem.id,
            status: "ACTIVE",
          }),
        ),
        /active treatment from this clinic/,
      );

      await updateTreatmentPlanFinance(
        clinicAId,
        patientA.id,
        plan.id,
        treatmentPlanFinanceSchema.parse({
          estimatedAmount: "12000.00",
          finalAmount: "10000.00",
          catalogItemId: catalogueItem.id,
          status: "ACTIVE",
        }),
      );

      const paymentInput = treatmentFinancialEntrySchema.parse({
        entryType: "PAYMENT",
        amount: "1500.00",
        paymentMethod: "UPI",
        paidAt: new Date().toISOString(),
        reference: `PAY-${randomUUID()}`,
        notes: "",
        requestKey: randomUUID(),
      });
      const payment = await createTreatmentPlanFinancialEntry(
        clinicAId,
        patientA.id,
        plan.id,
        userAId,
        paymentInput,
      );
      for (const supabase of [supabaseA, supabaseB]) {
        const { data, error } = await supabase
          .from("treatment_financial_entries")
          .select("id")
          .eq("id", payment.id);
        assert.ok(
          error || !data?.length,
          "Authenticated browser users must not read financial ledger rows.",
        );
      }
      const { error: financialEntryInsertError } = await supabaseB
        .from("treatment_financial_entries")
        .insert({
          clinicId: clinicAId,
          patientId: patientA.id,
          treatmentPlanId: plan.id,
          createdByUserId: userAId,
          entryType: "PAYMENT",
          paymentMethod: "CASH",
          amount: "1.00",
          requestKey: randomUUID(),
          requestHash: "0".repeat(64),
          paidAt: new Date().toISOString(),
        });
      assert.ok(
        financialEntryInsertError,
        "Authenticated browser users must not write financial ledger rows.",
      );

      const receipt = await getTreatmentPaymentReceipt(
        clinicAId,
        patientA.id,
        plan.id,
        payment.id,
      );
      assert.ok(receipt);
      assert.equal(receipt.receiptNumber, payment.receiptNumber);
      assert.equal(receipt.patient.fullName, patientInput.fullName);

      const refundInput = treatmentFinancialEntrySchema.parse({
        entryType: "REFUND",
        paymentMethod: PaymentMethod.CASH,
        amount: "250.00",
        paidAt: new Date().toISOString(),
        notes: "Synthetic partial refund.",
        requestKey: randomUUID(),
      });
      await createTreatmentPlanFinancialEntry(
        clinicAId,
        patientA.id,
        plan.id,
        userAId,
        refundInput,
      );
      const summary = await getClinicTreatmentFinanceSummary(clinicAId);
      assert.equal(summary.collectionsThisMonth, 1250);
      const receivablesAging = await getClinicReceivablesAging(
        clinicAId,
        "Asia/Kolkata",
      );
      const otherClinicReceivablesAging = await getClinicReceivablesAging(
        clinicBId,
        "Asia/Kolkata",
      );
      assert.ok(
        receivablesAging.items.some((item) => item.id === plan.id),
        "Clinic A's receivables report must include its outstanding treatment plan.",
      );
      assert.equal(
        otherClinicReceivablesAging.totalPlans,
        0,
        "Clinic B's raw SQL receivables report must not include Clinic A's treatment plan.",
      );
      const otherClinicSummary =
        await getClinicTreatmentFinanceSummary(clinicBId);
      assert.equal(
        otherClinicSummary.collectionsThisMonth,
        0,
        "Clinic B's raw SQL finance summary must not include Clinic A's collections.",
      );
      const persistedEntries =
        await freshReader.treatmentFinancialEntry.findMany({
          where: { clinicId: clinicAId, treatmentPlanId: plan.id },
        });
      assert.equal(persistedEntries.length, 2);

      const paymentArmPlan = await createClinicTreatmentPlan(
        clinicAId,
        patientA.id,
        planInput,
      );
      const refundArmPlan = await createClinicTreatmentPlan(
        clinicAId,
        patientA.id,
        planInput,
      );
      const reproductionPlanFinance = treatmentPlanFinanceSchema.parse({
        estimatedAmount: "12000.00",
        finalAmount: "10000.00",
        catalogItemId: catalogueItem.id,
        status: "ACTIVE",
      });
      await updateTreatmentPlanFinance(
        clinicAId,
        patientA.id,
        paymentArmPlan.id,
        reproductionPlanFinance,
      );
      await updateTreatmentPlanFinance(
        clinicAId,
        patientA.id,
        refundArmPlan.id,
        reproductionPlanFinance,
      );

      const reproductionPaidAt = new Date().toISOString();
      const paymentArmBaselineInput = treatmentFinancialEntrySchema.parse({
        entryType: "PAYMENT",
        amount: "1500.00",
        paymentMethod: "UPI",
        paidAt: reproductionPaidAt,
        notes: "",
        requestKey: randomUUID(),
      });
      console.info("[financial-ledger-repro] baseline-payment.payment-arm");
      await createTreatmentPlanFinancialEntry(
        clinicAId,
        patientA.id,
        paymentArmPlan.id,
        userAId,
        paymentArmBaselineInput,
      );

      const refundArmBaselineInput = treatmentFinancialEntrySchema.parse({
        entryType: "PAYMENT",
        amount: "1500.00",
        paymentMethod: "UPI",
        paidAt: reproductionPaidAt,
        notes: "",
        requestKey: randomUUID(),
      });
      console.info("[financial-ledger-repro] baseline-payment.refund-arm");
      await createTreatmentPlanFinancialEntry(
        clinicAId,
        patientA.id,
        refundArmPlan.id,
        userAId,
        refundArmBaselineInput,
      );

      const measuredPaymentInput = treatmentFinancialEntrySchema.parse({
        entryType: "PAYMENT",
        amount: "250.00",
        paymentMethod: "UPI",
        paidAt: reproductionPaidAt,
        notes: "",
        requestKey: randomUUID(),
      });
      console.info("[financial-ledger-repro] measured-payment");
      const measuredPayment = await createTreatmentPlanFinancialEntry(
        clinicAId,
        patientA.id,
        paymentArmPlan.id,
        userAId,
        measuredPaymentInput,
      );
      assert.ok(measuredPayment.id);
      assert.ok(measuredPayment.receiptNumber);

      const measuredRefundInput = treatmentFinancialEntrySchema.parse({
        entryType: "REFUND",
        paymentMethod: PaymentMethod.CASH,
        amount: "250.00",
        paidAt: reproductionPaidAt,
        notes: "Synthetic controlled reproduction refund.",
        requestKey: randomUUID(),
      });
      console.info("[financial-ledger-repro] measured-refund");
      const measuredRefund = await createTreatmentPlanFinancialEntry(
        clinicAId,
        patientA.id,
        refundArmPlan.id,
        userAId,
        measuredRefundInput,
      );
      assert.ok(measuredRefund.id);
      assert.equal(measuredRefund.receiptNumber, null);
    },
  );

  await t.test(
    "treatment visits persist status changes, deny foreign IDs and handle concurrent updates",
    async () => {
      assert.equal(
        await getClinicTreatmentPlan(clinicAId, patientA.id, plan.id).then(
          (result) => result?.id,
        ),
        plan.id,
      );
      assert.equal(
        await getClinicTreatmentPlan(clinicBId, patientA.id, plan.id),
        null,
      );
      await assert.rejects(
        createClinicTreatmentPlan(clinicAId, randomUUID(), planInput),
        TreatmentPatientNotFoundError,
      );

      const visit = persistedPlan.visits[0];
      await updateClinicTreatmentVisitStatus(
        clinicAId,
        patientA.id,
        plan.id,
        visit.id,
        TreatmentVisitStatus.COMPLETED,
      );
      assert.equal(
        (
          await freshReader.treatmentVisit.findUniqueOrThrow({
            where: { id: visit.id },
          })
        ).status,
        TreatmentVisitStatus.COMPLETED,
      );
      assert.equal(
        (
          await freshReader.appointment.findFirstOrThrow({
            where: {
              clinicId: clinicAId,
              treatmentVisitId: visit.id,
              status: AppointmentStatus.SCHEDULED,
            },
          })
        ).status,
        AppointmentStatus.SCHEDULED,
        "Completing a treatment visit must not implicitly complete its appointment.",
      );
      await assert.rejects(
        updateClinicTreatmentVisitStatus(
          clinicAId,
          patientA.id,
          plan.id,
          visit.id,
          TreatmentVisitStatus.PENDING,
        ),
        TreatmentVisitTransitionError,
      );

      const nextVisit = persistedPlan.visits[1];
      const updates = await Promise.allSettled([
        updateClinicTreatmentVisitStatus(
          clinicAId,
          patientA.id,
          plan.id,
          nextVisit.id,
          TreatmentVisitStatus.CONFIRMED,
        ),
        updateClinicTreatmentVisitStatus(
          clinicAId,
          patientA.id,
          plan.id,
          nextVisit.id,
          TreatmentVisitStatus.RESCHEDULED,
        ),
      ]);
      assert.ok(updates.some((result) => result.status === "fulfilled"));
      const finalVisit = await freshReader.treatmentVisit.findUniqueOrThrow({
        where: { id: nextVisit.id },
      });
      for (const result of updates) {
        if (result.status === "rejected") {
          const reason = result.reason;
          const errorDetails =
            reason instanceof Error
              ? `name=${reason.name}, message=${reason.message}, code=${
                  "code" in reason ? String(reason.code) : "unavailable"
                }`
              : `name=unknown, message=${String(reason)}, code=unavailable`;
          assert.ok(
            reason instanceof Error &&
              "code" in reason &&
              reason.code === "P2034",
            `Concurrent treatment update may fail only on a serialization conflict. ${errorDetails}`,
          );
        }
      }
      assert.ok(
        [TreatmentVisitStatus.CONFIRMED, TreatmentVisitStatus.RESCHEDULED].some(
          (status) => status === finalVisit.status,
        ),
      );
    },
  );

  await t.test(
    "recalls persist, prevent concurrent duplicates and stay clinic-scoped",
    async () => {
      const recallInput = {
        type: PreventiveRecallType.CLEANING,
        customName: null,
        intervalMonths: null,
        dueDate: "2099-03-10",
        notes: "Synthetic recall.",
      };
      const concurrentCreates = await Promise.allSettled([
        createClinicRecall(clinicAId, patientA.id, recallInput),
        createClinicRecall(clinicAId, patientA.id, recallInput),
      ]);
      assert.equal(
        concurrentCreates.filter((result) => result.status === "fulfilled")
          .length,
        1,
      );
      const rejected = concurrentCreates.find(
        (result) => result.status === "rejected",
      );
      assert.ok(rejected && rejected.status === "rejected");
      assert.ok(
        rejected.reason instanceof Error &&
          "code" in rejected.reason &&
          ["P2002", "P2034"].includes(String(rejected.reason.code)),
        "Concurrent duplicate recall may fail only on a uniqueness/serialization conflict.",
      );
      await assert.rejects(
        createClinicRecall(clinicAId, patientA.id, recallInput),
        (error: unknown) => isDuplicateActiveRecall(error),
      );

      const successfulRecall = concurrentCreates.find(
        (result) => result.status === "fulfilled",
      );
      assert.ok(successfulRecall && successfulRecall.status === "fulfilled");
      const recallId = successfulRecall.value.id;
      const recall = await getClinicRecall(clinicAId, recallId);
      assert.ok(recall);
      assert.equal(recall.status, PreventiveRecallStatus.ACTIVE);
      assert.equal(await getClinicRecall(clinicBId, recallId), null);
      await assert.rejects(
        createClinicRecall(clinicAId, randomUUID(), recallInput),
        RecallPatientNotFoundError,
      );

      await updateClinicRecallStatus(
        clinicAId,
        recallId,
        PreventiveRecallStatus.COMPLETED,
      );
      assert.equal(
        (
          await freshReader.preventiveRecall.findUniqueOrThrow({
            where: { id: recallId },
          })
        ).status,
        PreventiveRecallStatus.COMPLETED,
      );
    },
  );

  await t.test(
    "manual WhatsApp records are consent-aware, durable and idempotent",
    async () => {
      const visit = persistedPlan.visits[1];
      const messageInput = {
        clinicId: clinicAId,
        senderUserId: userAId,
        clientRequestId: randomUUID(),
        kind: "treatment-visit" as const,
        relatedRecordId: visit.id,
        message: "Synthetic reminder for integration testing.",
        templateId: null,
      };
      const first = await recordManualWhatsAppReminder(messageInput);
      const retry = await recordManualWhatsAppReminder(messageInput);
      assert.equal(retry.id, first.id);
      assert.equal(retry.alreadyRecorded, true);
      assert.ok(
        await freshReader.messageLog.findFirst({
          where: {
            id: first.id,
            clinicId: clinicAId,
            status: "MANUALLY_RECORDED_SENT",
          },
        }),
      );
      await assert.rejects(
        recordManualWhatsAppReminder({
          ...messageInput,
          message: "Changed message must not reuse the idempotency key.",
        }),
        ReminderIdempotencyConflictError,
      );
      await assert.rejects(
        recordManualWhatsAppReminder({
          ...messageInput,
          clientRequestId: randomUUID(),
          relatedRecordId: randomUUID(),
        }),
        ReminderRecordNotFoundError,
      );
      await assert.rejects(
        recordManualWhatsAppReminder({
          ...messageInput,
          clinicId: clinicBId,
        }),
        ReminderRecordNotFoundError,
      );

      const noConsentPatient = await createClinicPatient(
        clinicAId,
        patientInputSchema.parse({
          fullName: `${marker} No Consent`,
          phoneNumber: syntheticPhone(),
          whatsappOptIn: false,
          notes: "",
        }),
      );
      const noConsentPlan = await createClinicTreatmentPlan(
        clinicAId,
        noConsentPatient.id,
        createTreatmentPlanSchema.parse({
          type: TreatmentType.ROOT_CANAL,
          customName: "",
          notes: "Synthetic treatment plan without messaging consent.",
          totalVisits: 1,
          dueDates: ["2099-04-10"],
        }),
      );
      const noConsentVisit = await freshReader.treatmentVisit.findFirstOrThrow({
        where: { treatmentPlanId: noConsentPlan.id },
      });
      await assert.rejects(
        recordManualWhatsAppReminder({
          ...messageInput,
          clientRequestId: randomUUID(),
          relatedRecordId: noConsentVisit.id,
        }),
        WhatsAppConsentRequiredError,
      );
    },
  );

  await t.test(
    "database-backed follow-up queue returns only the requested clinic's records",
    async () => {
      const clinicToday = "2099-01-01";
      const queue = await listFollowUpQueue(
        clinicAId,
        "reminder-sent",
        marker,
        1,
        clinicToday,
      );
      assert.ok(
        queue.items.some(
          (item) =>
            item.patientId === patientA.id &&
            item.clinicId === clinicAId &&
            item.kind === "treatment-visit",
        ),
      );
      const otherClinicQueue = await listFollowUpQueue(
        clinicBId,
        "reminder-sent",
        marker,
        1,
        clinicToday,
      );
      assert.equal(otherClinicQueue.items.length, 0);

      const clinicASummary = await getFollowUpSummary(clinicAId, clinicToday);
      const clinicBSummary = await getFollowUpSummary(clinicBId, clinicToday);
      assert.ok(clinicASummary["reminder-sent"] >= 1);
      assert.deepEqual(
        clinicBSummary,
        {
          "due-today": 0,
          overdue: 0,
          "reminder-sent": 0,
          confirmed: 0,
          "no-response": 0,
          completed: 0,
        },
        "Every raw SQL follow-up summary metric must remain isolated to the requested clinic.",
      );
    },
  );

  await t.test(
    "insurance records, audit history and private Storage enforce clinic ownership",
    async () => {
      const providerData = providerInputSchema.parse({
        name: `${marker} Synthetic TPA`,
        kind: "TPA",
        phoneNumber: "",
        email: "",
        website: "",
        claimInstructions: "",
        notes: "Synthetic integration-test provider.",
      });
      const provider = await createInsuranceProvider(clinicAId, providerData);
      const crossClinicProviderRead = await supabaseB
        .from("insurance_providers")
        .select("id, name, kind")
        .eq("id", provider.id);
      assert.ok(
        crossClinicProviderRead.error || !crossClinicProviderRead.data?.length,
        "Clinic B must not read Clinic A's insurance provider details.",
      );
      const crossClinicProviderUpdate = await supabaseB
        .from("insurance_providers")
        .update({ name: `${marker} unauthorized update` })
        .eq("id", provider.id)
        .select("id");
      assert.ok(
        crossClinicProviderUpdate.error ||
          !crossClinicProviderUpdate.data?.length,
        "Clinic B must not update Clinic A's insurance provider.",
      );
      const unchangedProvider = await freshReader.insuranceProvider.findFirst({
        where: { id: provider.id, clinicId: clinicAId },
        select: { id: true, name: true },
      });
      assert.ok(unchangedProvider);
      assert.equal(
        unchangedProvider.name,
        providerData.name,
        "Denied cross-clinic updates must preserve Clinic A's provider.",
      );
      await assert.rejects(
        createInsuranceProvider(clinicAId, providerData),
        (error: unknown) =>
          error instanceof Error && "code" in error && error.code === "P2002",
      );

      const policyData = policyInputSchema.parse({
        patientId: patientA.id,
        providerId: provider.id,
        policyNumber: `TEST-${randomUUID()}`,
        productName: "Synthetic policy product",
        uin: "TEST-UIN",
        dentalCoverageStatus: "NOT_VERIFIED",
        policyWordingReference: "Synthetic test policy wording.",
        customerInformationSheetReceived: true,
        preExistingWaitingMonths: "",
        specificWaitingMonths: "",
        memberReference: "",
        validFrom: "2020-01-01",
        validUntil: "2100-12-31",
        coverageLimit: "50000",
        deductible: "1000",
        coPaymentPercent: "10",
        exclusions: "",
        coverageNotes: "Synthetic test policy only.",
      });
      const policy = await createInsurancePolicy(clinicAId, policyData);
      const crossClinicPolicyRead = await supabaseB
        .from("insurance_policies")
        .select("id")
        .eq("id", policy.id);
      assert.ok(
        crossClinicPolicyRead.error || !crossClinicPolicyRead.data?.length,
        "Clinic B must not read Clinic A's insurance policy details.",
      );
      assert.ok(
        await freshReader.insurancePolicy.findFirst({
          where: { id: policy.id, clinicId: clinicAId, patientId: patientA.id },
        }),
      );
      const crossClinicPolicyUpdate = await supabaseB
        .from("insurance_policies")
        .update({ coverageNotes: "Unauthorized cross-clinic policy update" })
        .eq("id", policy.id)
        .select("id");
      assert.ok(
        crossClinicPolicyUpdate.error || !crossClinicPolicyUpdate.data?.length,
        "Clinic B must not update Clinic A's insurance policy.",
      );
      const crossClinicPolicyDelete = await supabaseB
        .from("insurance_policies")
        .delete()
        .eq("id", policy.id)
        .select("id");
      assert.ok(
        crossClinicPolicyDelete.error || !crossClinicPolicyDelete.data?.length,
        "Clinic B must not delete Clinic A's insurance policy.",
      );
      const unchangedPolicy = await freshReader.insurancePolicy.findFirst({
        where: { id: policy.id, clinicId: clinicAId },
        select: { id: true, coverageNotes: true },
      });
      assert.ok(unchangedPolicy);
      assert.equal(
        unchangedPolicy.coverageNotes,
        policyData.coverageNotes,
        "Denied cross-clinic policy mutations must preserve Clinic A's policy.",
      );

      const preAuthorization = await createInsurancePreAuthorization(
        clinicAId,
        userAId,
        {
          patientId: patientA.id,
          policyId: policy.id,
          treatmentPlanId: plan.id,
          proposedTreatment: "Synthetic dental procedure",
          estimatedCost: "10000.00",
          requestReference: `PRE-${randomUUID()}`,
        },
      );
      await assert.rejects(
        updateInsurancePreAuthorizationStatus(
          clinicAId,
          userAId,
          preAuthorization.id,
          {
            status: InsurancePreAuthorizationStatus.APPROVED,
            approvedAmount: "7000.00",
            conditions: null,
            expiresAt: null,
            rejectionReason: null,
          },
        ),
        InsuranceValidationError,
      );
      await updateInsurancePreAuthorizationStatus(
        clinicAId,
        userAId,
        preAuthorization.id,
        {
          status: InsurancePreAuthorizationStatus.SUBMITTED,
          approvedAmount: null,
          conditions: null,
          expiresAt: null,
          rejectionReason: null,
        },
      );
      await updateInsurancePreAuthorizationStatus(
        clinicAId,
        userAId,
        preAuthorization.id,
        {
          status: InsurancePreAuthorizationStatus.PARTIALLY_APPROVED,
          approvedAmount: "7000.00",
          conditions: "Synthetic approval conditions.",
          expiresAt: new Date("2099-12-31T23:59:59.999Z"),
          rejectionReason: null,
        },
      );
      assert.equal(
        (
          await freshReader.insurancePreAuthorization.findUniqueOrThrow({
            where: { id: preAuthorization.id },
          })
        ).status,
        InsurancePreAuthorizationStatus.PARTIALLY_APPROVED,
      );
      const {
        data: crossClinicPreAuthorizationRead,
        error: crossClinicPreAuthorizationReadError,
      } = await supabaseB
        .from("insurance_pre_authorizations")
        .select("id, status, proposedTreatment, requestReference")
        .eq("id", preAuthorization.id);
      assertSupabaseReadIsolated(
        crossClinicPreAuthorizationReadError,
        crossClinicPreAuthorizationRead,
        "Clinic B must not read Clinic A's insurance pre-authorization details.",
      );
      const crossClinicPreAuthorizationUpdate = await supabaseB
        .from("insurance_pre_authorizations")
        .update({ proposedTreatment: "Unauthorized cross-clinic update" })
        .eq("id", preAuthorization.id)
        .select("id");
      assert.ok(
        crossClinicPreAuthorizationUpdate.error ||
          !crossClinicPreAuthorizationUpdate.data?.length,
        "Clinic B must not update Clinic A's insurance pre-authorization.",
      );
      const crossClinicPreAuthorizationDelete = await supabaseB
        .from("insurance_pre_authorizations")
        .delete()
        .eq("id", preAuthorization.id)
        .select("id");
      assert.ok(
        crossClinicPreAuthorizationDelete.error ||
          !crossClinicPreAuthorizationDelete.data?.length,
        "Clinic B must not delete Clinic A's insurance pre-authorization.",
      );
      const unchangedPreAuthorization =
        await freshReader.insurancePreAuthorization.findFirst({
          where: { id: preAuthorization.id, clinicId: clinicAId },
          select: { id: true, proposedTreatment: true, status: true },
        });
      assert.ok(unchangedPreAuthorization);
      assert.equal(
        unchangedPreAuthorization.proposedTreatment,
        "Synthetic dental procedure",
        "Denied cross-clinic writes must preserve the pre-authorization details.",
      );
      assert.equal(
        unchangedPreAuthorization.status,
        InsurancePreAuthorizationStatus.PARTIALLY_APPROVED,
        "Denied cross-clinic writes must preserve the pre-authorization status.",
      );

      const claimData = claimInputSchema.parse({
        patientId: patientA.id,
        policyId: policy.id,
        treatmentPlanId: plan.id,
        preAuthorizationId: preAuthorization.id,
        type: InsuranceClaimType.CASHLESS,
        treatmentDetails: "Synthetic dental procedure",
        treatmentDate: "2099-01-10",
        estimatedCost: "10000",
        amountClaimed: "8000",
        claimReference: "",
        notes: "Synthetic integration-test claim.",
      });
      const claim = await createInsuranceClaim(clinicAId, userAId, claimData);
      const storedClaim = await freshReader.insuranceClaim.findFirst({
        where: { id: claim.id, clinicId: clinicAId },
        include: { documents: true, activities: true },
      });
      assert.ok(storedClaim);
      assert.equal(storedClaim.status, InsuranceClaimStatus.DRAFT);
      assert.equal(storedClaim.documents.length, 3);
      assert.ok(storedClaim.activities.length >= 4);
      assert.equal(await getInsuranceClaim(clinicBId, claim.id), null);
      const clinicAActivityForBrowserRead = storedClaim.activities[0];
      assert.ok(clinicAActivityForBrowserRead);
      const {
        data: crossClinicInsuranceActivityRead,
        error: crossClinicInsuranceActivityReadError,
      } = await supabaseB
        .from("insurance_activities")
        .select("id, type, summary, details")
        .eq("id", clinicAActivityForBrowserRead.id);
      assertSupabaseReadIsolated(
        crossClinicInsuranceActivityReadError,
        crossClinicInsuranceActivityRead,
        "Clinic B must not read insurance activity metadata for Clinic A claims.",
      );
      const crossClinicInsuranceActivityUpdate = await supabaseB
        .from("insurance_activities")
        .update({ summary: "Unauthorized cross-clinic activity update" })
        .eq("id", clinicAActivityForBrowserRead.id)
        .select("id");
      assert.ok(
        crossClinicInsuranceActivityUpdate.error ||
          !crossClinicInsuranceActivityUpdate.data?.length,
        "Clinic B must not update Clinic A insurance activity records.",
      );
      const crossClinicInsuranceActivityDelete = await supabaseB
        .from("insurance_activities")
        .delete()
        .eq("id", clinicAActivityForBrowserRead.id)
        .select("id");
      assert.ok(
        crossClinicInsuranceActivityDelete.error ||
          !crossClinicInsuranceActivityDelete.data?.length,
        "Clinic B must not delete Clinic A insurance activity records.",
      );
      const unchangedInsuranceActivity =
        await freshReader.insuranceActivity.findFirst({
          where: {
            id: clinicAActivityForBrowserRead.id,
            clinicId: clinicAId,
          },
          select: { id: true, summary: true },
        });
      assert.ok(unchangedInsuranceActivity);
      assert.equal(
        unchangedInsuranceActivity.summary,
        clinicAActivityForBrowserRead.summary,
        "Denied cross-clinic mutations must preserve Clinic A's insurance activity audit record.",
      );
      const clinicADocumentForBrowserRead = storedClaim.documents[0];
      assert.ok(clinicADocumentForBrowserRead);
      const {
        data: crossClinicInsuranceDocumentRead,
        error: crossClinicInsuranceDocumentReadError,
      } = await supabaseB
        .from("insurance_documents")
        .select("id, name, status, storagePath")
        .eq("id", clinicADocumentForBrowserRead.id);
      assertSupabaseReadIsolated(
        crossClinicInsuranceDocumentReadError,
        crossClinicInsuranceDocumentRead,
        "Clinic B must not read insurance document metadata for Clinic A claims.",
      );
      const crossClinicInsuranceDocumentUpdate = await supabaseB
        .from("insurance_documents")
        .update({ name: "Unauthorized cross-clinic document update" })
        .eq("id", clinicADocumentForBrowserRead.id)
        .select("id");
      assert.ok(
        crossClinicInsuranceDocumentUpdate.error ||
          !crossClinicInsuranceDocumentUpdate.data?.length,
        "Clinic B must not update Clinic A's insurance document metadata.",
      );
      const crossClinicInsuranceDocumentDelete = await supabaseB
        .from("insurance_documents")
        .delete()
        .eq("id", clinicADocumentForBrowserRead.id)
        .select("id");
      assert.ok(
        crossClinicInsuranceDocumentDelete.error ||
          !crossClinicInsuranceDocumentDelete.data?.length,
        "Clinic B must not delete Clinic A's insurance document metadata.",
      );
      const unchangedInsuranceDocument =
        await freshReader.insuranceDocument.findFirst({
          where: {
            id: clinicADocumentForBrowserRead.id,
            clinicId: clinicAId,
          },
          select: { id: true, name: true },
        });
      assert.ok(unchangedInsuranceDocument);
      assert.equal(
        unchangedInsuranceDocument.name,
        clinicADocumentForBrowserRead.name,
        "Denied cross-clinic mutations must preserve Clinic A's insurance document metadata.",
      );
      const { data: browserVisibleClaims, error: browserClaimReadError } =
        await supabaseB
          .from("insurance_claims")
          .select("id")
          .eq("id", claim.id);
      assert.ok(browserClaimReadError || !browserVisibleClaims?.length);

      const { data: browserClaimUpdate, error: browserClaimUpdateError } =
        await supabaseB
          .from("insurance_claims")
          .update({ treatmentDetails: "Unauthorized cross-clinic update" })
          .eq("id", claim.id)
          .select("id");
      assert.ok(
        browserClaimUpdateError || !browserClaimUpdate?.length,
        "A different clinic's authenticated browser session must not update this insurance claim.",
      );

      const { data: browserClaimDelete, error: browserClaimDeleteError } =
        await supabaseB
          .from("insurance_claims")
          .delete()
          .eq("id", claim.id)
          .select("id");
      assert.ok(
        browserClaimDeleteError || !browserClaimDelete?.length,
        "A different clinic's authenticated browser session must not delete this insurance claim.",
      );

      const claimAfterDeniedBrowserWrites =
        await freshReader.insuranceClaim.findFirst({
          where: { id: claim.id, clinicId: clinicAId },
          select: { id: true, treatmentDetails: true },
        });
      assert.ok(claimAfterDeniedBrowserWrites);
      assert.equal(
        claimAfterDeniedBrowserWrites.treatmentDetails,
        claimData.treatmentDetails,
        "Denied cross-clinic browser writes must leave the insurance claim unchanged.",
      );
      assert.equal(
        claimInputSchema.safeParse({
          ...claimData,
          amountClaimed: "not-a-currency-amount",
        }).success,
        false,
      );

      await assert.rejects(
        createInsuranceClaim(clinicAId, userAId, {
          ...claimData,
          policyId: randomUUID(),
        }),
        InsuranceRecordNotFoundError,
      );
      await assert.rejects(
        updateInsuranceClaimStatus(clinicAId, userAId, claim.id, {
          status: InsuranceClaimStatus.PAID,
          approvedAmount: null,
          rejectionReason: null,
        }),
        InsuranceValidationError,
      );

      await assert.rejects(
        createInsuranceDocumentRequirement(clinicBId, userBId, claim.id, {
          type: InsuranceDocumentType.OTHER,
          name: `${marker} cross-clinic document`,
        }),
        InsuranceRecordNotFoundError,
      );

      const clinicADocument = storedClaim.documents[0];
      assert.ok(clinicADocument);
      await assert.rejects(
        updateInsuranceDocumentStatus(
          clinicBId,
          userBId,
          claim.id,
          clinicADocument.id,
          { status: "REJECTED", rejectionReason: "Cross-clinic test." },
        ),
        InsuranceRecordNotFoundError,
        "Clinic B cannot change the status of Clinic A's insurance document.",
      );
      await assert.rejects(
        authorizeInsuranceDocumentUpload(
          clinicBId,
          claim.id,
          clinicADocument.id,
          `${clinicBId}/${claim.id}/${clinicADocument.id}/${randomUUID()}.pdf`,
        ),
        InsuranceRecordNotFoundError,
        "Clinic B cannot authorize uploads against Clinic A's claim or document.",
      );

      const verifiedStoragePaths: string[] = [];
      for (const document of storedClaim.documents) {
        verifiedStoragePaths.push(
          await uploadAndVerifyInsuranceDocument(claim.id, document.id),
        );
      }

      if (process.env.DENTALFLOW_TEST_LOCAL === "true") {
        await rehearsePrivateDocumentRestore(
          clinicAId,
          claim.id,
          storedClaim.documents[0].id,
          verifiedStoragePaths[0],
          supabaseA,
          supabaseB,
          supabaseAnonymous,
        );
      }

      const membershipRevoked = await prisma.clinicMembership.updateMany({
        where: { clinicId: clinicAId, userId: userAId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      assert.equal(membershipRevoked.count, 1);
      try {
        const revokedMemberRead = await supabaseA.storage
          .from("dentalflow-insurance-private")
          .download(verifiedStoragePaths[0]);
        assert.ok(
          revokedMemberRead.error || !revokedMemberRead.data,
          "A revoked clinic member must lose Storage access to an existing document.",
        );
      } finally {
        const membershipRestored = await prisma.clinicMembership.updateMany({
          where: {
            clinicId: clinicAId,
            userId: userAId,
            revokedAt: { not: null },
          },
          data: { revokedAt: null },
        });
        assert.equal(membershipRestored.count, 1);
      }

      await updateInsuranceClaimStatus(clinicAId, userAId, claim.id, {
        status: InsuranceClaimStatus.SUBMITTED,
        approvedAmount: null,
        rejectionReason: null,
      });
      await updateInsuranceClaimStatus(clinicAId, userAId, claim.id, {
        status: InsuranceClaimStatus.UNDER_REVIEW,
        approvedAmount: null,
        rejectionReason: null,
      });
      await updateInsuranceClaimStatus(clinicAId, userAId, claim.id, {
        status: InsuranceClaimStatus.PARTIALLY_APPROVED,
        approvedAmount: "5000.00",
        rejectionReason: null,
      });
      const insurancePaymentReference = `PAY-${randomUUID()}`;
      const insurancePayment = await createInsurancePayment(
        clinicAId,
        userAId,
        claim.id,
        {
          kind: "INSURER_PAYMENT",
          amount: "1000.00",
          paidAt: new Date("2099-01-10T12:00:00.000Z"),
          reference: insurancePaymentReference,
          notes: "Synthetic partial insurer payment.",
        },
      );
      const {
        data: crossClinicInsurancePaymentRead,
        error: insurancePaymentReadError,
      } = await supabaseB
        .from("insurance_payments")
        .select("id, amount, reference")
        .eq("id", insurancePayment.id);
      assertSupabaseReadIsolated(
        insurancePaymentReadError,
        crossClinicInsurancePaymentRead,
        "Clinic B must not read insurance payment details for Clinic A claims.",
      );
      const crossClinicInsurancePaymentUpdate = await supabaseB
        .from("insurance_payments")
        .update({ reference: `UNAUTHORIZED-${randomUUID()}` })
        .eq("id", insurancePayment.id)
        .select("id");
      assert.ok(
        crossClinicInsurancePaymentUpdate.error ||
          !crossClinicInsurancePaymentUpdate.data?.length,
        "Clinic B must not update Clinic A's insurance payment.",
      );
      const crossClinicInsurancePaymentDelete = await supabaseB
        .from("insurance_payments")
        .delete()
        .eq("id", insurancePayment.id)
        .select("id");
      assert.ok(
        crossClinicInsurancePaymentDelete.error ||
          !crossClinicInsurancePaymentDelete.data?.length,
        "Clinic B must not delete Clinic A's insurance payment.",
      );
      const unchangedInsurancePayment =
        await freshReader.insurancePayment.findFirst({
          where: { id: insurancePayment.id, clinicId: clinicAId },
          select: { id: true, amount: true, reference: true },
        });
      assert.ok(unchangedInsurancePayment);
      assert.equal(
        unchangedInsurancePayment.amount.toString(),
        "1000",
        "Denied cross-clinic mutations must preserve the insurance payment amount.",
      );
      assert.equal(
        unchangedInsurancePayment.reference,
        insurancePaymentReference,
        "Denied cross-clinic mutations must preserve the insurance payment reference.",
      );

      const finalClaim = await freshReader.insuranceClaim.findUniqueOrThrow({
        where: { id: claim.id },
        include: { payments: true },
      });
      assert.equal(finalClaim.status, InsuranceClaimStatus.PARTIALLY_APPROVED);
      assert.equal(finalClaim.payments.length, 1);
      assert.equal(finalClaim.payments[0].amount.toString(), "1000");
      assert.equal(
        (await getInsuranceDashboard(clinicAId)).outstandingInsurerPayments,
        "4000.00",
      );

      const uploadedPath =
        uploadedStoragePaths[uploadedStoragePaths.length - 1];
      assert.ok(uploadedPath);
      const { data: allowedDownload, error: allowedDownloadError } =
        await supabaseA.storage
          .from("dentalflow-insurance-private")
          .download(uploadedPath);
      assert.equal(allowedDownloadError, null);
      assert.ok(allowedDownload);
      const { data: deniedDownload, error: deniedDownloadError } =
        await supabaseB.storage
          .from("dentalflow-insurance-private")
          .download(uploadedPath);
      assert.ok(deniedDownloadError || !deniedDownload);

      const crossClinicStorageUpload = await supabaseB.storage
        .from("dentalflow-insurance-private")
        .upload(
          uploadedPath + ".unauthorized",
          new Blob(["unauthorized clinic B upload"], {
            type: "application/pdf",
          }),
          { contentType: "application/pdf", upsert: false },
        );
      assert.ok(
        crossClinicStorageUpload.error,
        "Clinic B must not upload objects into Clinic A private storage namespace.",
      );

      const crossClinicStorageDelete = await supabaseB.storage
        .from("dentalflow-insurance-private")
        .remove([uploadedPath]);
      assert.ok(
        crossClinicStorageDelete.error ||
          !crossClinicStorageDelete.data?.length,
        "Clinic B must not delete Clinic A private insurance objects.",
      );
      const { data: preservedClinicAFile, error: preservedClinicAFileError } =
        await supabaseA.storage
          .from("dentalflow-insurance-private")
          .download(uploadedPath);
      assert.equal(
        preservedClinicAFileError,
        null,
        "A denied cross-clinic delete must leave Clinic A file accessible.",
      );
      assert.ok(preservedClinicAFile);

      const replaceableDocument = await createInsuranceDocumentRequirement(
        clinicAId,
        userAId,
        claim.id,
        {
          type: InsuranceDocumentType.OTHER,
          name: `${marker} replaceable document`,
        },
      );
      const malformedStoragePaths = [
        `${clinicBId}/${claim.id}/${replaceableDocument.id}/${randomUUID()}.pdf`,
        `${clinicAId}/${claim.id}/${randomUUID()}/${randomUUID()}.pdf`,
        `${clinicAId}/${claim.id}/${replaceableDocument.id}/../${randomUUID()}.pdf`,
        `${clinicAId}/${claim.id}/${replaceableDocument.id}/${randomUUID()}.exe`,
      ];
      for (const malformedPath of malformedStoragePaths) {
        await assert.rejects(
          authorizeInsuranceDocumentUpload(
            clinicAId,
            claim.id,
            replaceableDocument.id,
            malformedPath,
          ),
          InsuranceRecordNotFoundError,
          "Insurance uploads must reject paths outside the exact clinic/claim/document namespace and allowed filename format.",
        );
      }

      const originalPath = `${clinicAId}/${claim.id}/${replaceableDocument.id}/${randomUUID()}.pdf`;
      uploadedStoragePaths.push(originalPath);
      await authorizeInsuranceDocumentUpload(
        clinicAId,
        claim.id,
        replaceableDocument.id,
        originalPath,
      );
      await uploadInsuranceStorageObject(supabaseA, originalPath);
      await registerInsuranceDocumentUpload(
        clinicAId,
        userAId,
        claim.id,
        replaceableDocument.id,
        originalPath,
      );
      await updateInsuranceDocumentStatus(
        clinicAId,
        userAId,
        claim.id,
        replaceableDocument.id,
        { status: "REJECTED", rejectionReason: "Synthetic test rejection." },
      );

      const otherDocument = await createInsuranceDocumentRequirement(
        clinicAId,
        userAId,
        claim.id,
        {
          type: InsuranceDocumentType.OTHER,
          name: `${marker} other document`,
        },
      );
      const arbitrarySiblingPath = `${clinicAId}/${claim.id}/${replaceableDocument.id}/${randomUUID()}.pdf`;
      const arbitraryClinicPath = `${clinicAId}/${claim.id}/${replaceableDocument.id}/${randomUUID()}.pdf`;
      const differentDocumentPath = `${clinicAId}/${claim.id}/${otherDocument.id}/${randomUUID()}.pdf`;
      uploadedStoragePaths.push(
        arbitrarySiblingPath,
        arbitraryClinicPath,
        differentDocumentPath,
      );
      const unauthorizedUpload = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .upload(
          arbitrarySiblingPath,
          new Blob(["synthetic unauthorized upload"], {
            type: "application/pdf",
          }),
          { contentType: "application/pdf", upsert: false },
        );
      assert.ok(
        unauthorizedUpload.error,
        "A Storage upload without an exact-path intent must be denied.",
      );
      await authorizeInsuranceDocumentUpload(
        clinicAId,
        claim.id,
        otherDocument.id,
        differentDocumentPath,
      );
      await uploadInsuranceStorageObject(supabaseA, differentDocumentPath);
      await registerInsuranceDocumentUpload(
        clinicAId,
        userAId,
        claim.id,
        otherDocument.id,
        differentDocumentPath,
      );

      const replacementPath = `${clinicAId}/${claim.id}/${replaceableDocument.id}/${randomUUID()}.pdf`;
      const concurrentReplacementPath = `${clinicAId}/${claim.id}/${replaceableDocument.id}/${randomUUID()}.pdf`;
      uploadedStoragePaths.push(replacementPath);
      uploadedStoragePaths.push(concurrentReplacementPath);
      await Promise.all([
        authorizeInsuranceDocumentUpload(
          clinicAId,
          claim.id,
          replaceableDocument.id,
          replacementPath,
        ),
        authorizeInsuranceDocumentUpload(
          clinicAId,
          claim.id,
          replaceableDocument.id,
          concurrentReplacementPath,
        ),
      ]);
      await uploadInsuranceStorageObject(supabaseA, replacementPath);
      await uploadInsuranceStorageObject(supabaseA, concurrentReplacementPath);
      const concurrentRegistrations = await Promise.all([
        registerInsuranceDocumentUpload(
          clinicAId,
          userAId,
          claim.id,
          replaceableDocument.id,
          replacementPath,
        ),
        registerInsuranceDocumentUpload(
          clinicAId,
          userAId,
          claim.id,
          replaceableDocument.id,
          concurrentReplacementPath,
        ),
      ]);
      assert.equal(
        concurrentRegistrations.filter(
          (registration) => registration.registered,
        ).length,
        1,
        "Only one concurrent replacement may become the current document.",
      );
      const winningReplacementPath = concurrentRegistrations[0].registered
        ? replacementPath
        : concurrentReplacementPath;
      const losingReplacementPath = concurrentRegistrations[0].registered
        ? concurrentReplacementPath
        : replacementPath;
      assert.ok(
        concurrentRegistrations.some(
          (registration) =>
            !registration.registered && registration.cleanupAuthorized,
        ),
        "The losing upload must receive exact-path cleanup authorization.",
      );
      const queuedClaim = await getInsuranceClaim(clinicAId, claim.id);
      const queuedDocument = queuedClaim?.documents.find(
        (document) => document.id === replaceableDocument.id,
      );
      assert.deepEqual(
        queuedDocument?.pendingCleanupPaths.sort(),
        [originalPath, losingReplacementPath].sort(),
        "Both superseded and losing-upload paths must remain available for retries.",
      );

      const replacedFileCleanup = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([originalPath]);
      assert.equal(
        replacedFileCleanup.error,
        null,
        "The exact superseded path must remain deletable for replacement cleanup.",
      );
      assert.equal(
        await completeInsuranceDocumentStorageCleanup(
          clinicAId,
          claim.id,
          replaceableDocument.id,
          originalPath,
        ),
        true,
      );
      const crossClinicCleanup = await supabaseB.storage
        .from("dentalflow-insurance-private")
        .remove([losingReplacementPath]);
      assert.ok(
        crossClinicCleanup.error || crossClinicCleanup.data.length === 0,
        "A different clinic cannot retry another clinic's cleanup.",
      );
      const cleanupAfterDeniedRetry = await getInsuranceClaim(
        clinicAId,
        claim.id,
      );
      assert.ok(
        cleanupAfterDeniedRetry?.documents
          .find((document) => document.id === replaceableDocument.id)
          ?.pendingCleanupPaths.includes(losingReplacementPath),
        "A failed unauthorized delete must not consume the cleanup authorization.",
      );
      const losingUploadCleanup = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([losingReplacementPath]);
      assert.equal(losingUploadCleanup.error, null);
      assert.equal(
        await completeInsuranceDocumentStorageCleanup(
          clinicAId,
          claim.id,
          replaceableDocument.id,
          losingReplacementPath,
        ),
        true,
        "The losing concurrent upload's cleanup authorization must be finalizable.",
      );

      const arbitrarySiblingDelete = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([arbitrarySiblingPath]);
      assert.ok(
        arbitrarySiblingDelete.error ||
          arbitrarySiblingDelete.data.length === 0,
        "An unregistered sibling object must not be deleted.",
      );
      const arbitraryClinicDelete = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([arbitraryClinicPath]);
      assert.ok(
        arbitraryClinicDelete.error || arbitraryClinicDelete.data.length === 0,
        "An arbitrary object under a member clinic prefix must not be deletable.",
      );

      const differentDocumentStillExists = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .download(differentDocumentPath);
      assert.equal(differentDocumentStillExists.error, null);
      assert.ok(
        differentDocumentStillExists.data,
        "A registered current document remains accessible.",
      );
      const differentDocumentCleanup = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([differentDocumentPath]);
      assert.ok(
        differentDocumentCleanup.error ||
          differentDocumentCleanup.data.length === 0,
        "A registered current document must not be directly deletable.",
      );

      const registeredDocumentDelete = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([winningReplacementPath]);
      assert.ok(
        registeredDocumentDelete.error ||
          registeredDocumentDelete.data.length === 0,
        "A current document must be deletable only through replacement cleanup.",
      );
      const currentDocumentStillExists = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .download(winningReplacementPath);
      assert.equal(currentDocumentStillExists.error, null);
      assert.ok(
        currentDocumentStillExists.data,
        "Denied direct deletion must preserve the current document object.",
      );
      assert.equal(
        await completeInsuranceDocumentStorageCleanup(
          clinicAId,
          claim.id,
          replaceableDocument.id,
          winningReplacementPath,
        ),
        false,
        "A current object cannot have its cleanup authorization finalized.",
      );
      const interruptedUploadDocument =
        await createInsuranceDocumentRequirement(clinicAId, userAId, claim.id, {
          type: InsuranceDocumentType.OTHER,
          name: `${marker} interrupted upload document`,
        });
      const interruptedUploadPath = `${clinicAId}/${claim.id}/${interruptedUploadDocument.id}/${randomUUID()}.pdf`;
      await authorizeInsuranceDocumentUpload(
        clinicAId,
        claim.id,
        interruptedUploadDocument.id,
        interruptedUploadPath,
      );
      await uploadInsuranceStorageObject(supabaseA, interruptedUploadPath);
      const pendingUploadClaim = await getInsuranceClaim(clinicAId, claim.id);
      assert.ok(
        pendingUploadClaim?.documents
          .find((document) => document.id === interruptedUploadDocument.id)
          ?.pendingCleanupPaths.includes(interruptedUploadPath),
        "An upload interrupted before document registration must remain tracked.",
      );
      const failedUploadCleanup = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([interruptedUploadPath]);
      assert.equal(failedUploadCleanup.error, null);
      const cleanupBeforeFinalization = await getInsuranceClaim(
        clinicAId,
        claim.id,
      );
      assert.ok(
        cleanupBeforeFinalization?.documents
          .find((document) => document.id === interruptedUploadDocument.id)
          ?.pendingCleanupPaths.includes(interruptedUploadPath),
        "A deleted object remains queued until cleanup finalization succeeds.",
      );
      assert.equal(
        await completeInsuranceDocumentStorageCleanup(
          clinicAId,
          claim.id,
          interruptedUploadDocument.id,
          interruptedUploadPath,
        ),
        true,
        "The upload intent can be finalized after Storage deletion.",
      );

      const clinicBPatient = await createClinicPatient(
        clinicBId,
        patientInputSchema.parse({
          fullName: `${marker} Insurance Patient B`,
          phoneNumber: syntheticPhone(),
          whatsappOptIn: false,
          notes: "",
        }),
      );
      const clinicBProvider = await createInsuranceProvider(
        clinicBId,
        providerData,
      );
      const clinicBPolicy = await createInsurancePolicy(clinicBId, {
        ...policyData,
        patientId: clinicBPatient.id,
        providerId: clinicBProvider.id,
        policyNumber: `TEST-${randomUUID()}`,
      });
      const clinicBClaim = await createInsuranceClaim(clinicBId, userBId, {
        ...claimData,
        patientId: clinicBPatient.id,
        policyId: clinicBPolicy.id,
        treatmentPlanId: null,
        preAuthorizationId: null,
        type: InsuranceClaimType.REIMBURSEMENT,
      });
      const clinicBDocument = await createInsuranceDocumentRequirement(
        clinicBId,
        userBId,
        clinicBClaim.id,
        {
          type: InsuranceDocumentType.OTHER,
          name: `${marker} clinic B document`,
        },
      );
      const clinicBStoragePath = `${clinicBId}/${clinicBClaim.id}/${clinicBDocument.id}/${randomUUID()}.pdf`;
      uploadedStoragePathsB.push(clinicBStoragePath);
      await authorizeInsuranceDocumentUpload(
        clinicBId,
        clinicBClaim.id,
        clinicBDocument.id,
        clinicBStoragePath,
      );
      await uploadInsuranceStorageObject(supabaseB, clinicBStoragePath);
      await registerInsuranceDocumentUpload(
        clinicBId,
        userBId,
        clinicBClaim.id,
        clinicBDocument.id,
        clinicBStoragePath,
      );

      const clinicAReadOfClinicBFile = await supabaseA.storage
        .from("dentalflow-insurance-private")
        .download(clinicBStoragePath);
      assert.ok(
        clinicAReadOfClinicBFile.error || !clinicAReadOfClinicBFile.data,
        "Clinic A must not read Clinic B's private insurance document.",
      );

      const clinicBReadOfClinicAFile = await supabaseB.storage
        .from("dentalflow-insurance-private")
        .download(uploadedStoragePaths[0]);
      assert.ok(
        clinicBReadOfClinicAFile.error || !clinicBReadOfClinicAFile.data,
        "Clinic B must not read Clinic A's private insurance document.",
      );

      const revokedAt = new Date();
      const revokedMembership = await prisma.clinicMembership.updateMany({
        where: {
          userId: userBId,
          clinicId: clinicBId,
          active: true,
          revokedAt: null,
        },
        data: { active: false, revokedAt },
      });
      assert.equal(revokedMembership.count, 1);
      try {
        const revokedMemberRead = await supabaseB.storage
          .from("dentalflow-insurance-private")
          .download(clinicBStoragePath);
        assert.ok(
          revokedMemberRead.error || !revokedMemberRead.data,
          "A revoked clinic member must lose access to that clinic's private insurance files.",
        );
      } finally {
        await prisma.clinicMembership.updateMany({
          where: { userId: userBId, clinicId: clinicBId, revokedAt },
          data: { active: true, revokedAt: null },
        });
      }

      await supabaseA.storage
        .from("dentalflow-insurance-private")
        .remove([clinicBStoragePath]);
      const clinicBFileStillExists = await supabaseB.storage
        .from("dentalflow-insurance-private")
        .download(clinicBStoragePath);
      assert.equal(clinicBFileStillExists.error, null);
      assert.ok(clinicBFileStillExists.data);
      const clinicBCleanup = await supabaseB.storage
        .from("dentalflow-insurance-private")
        .remove([clinicBStoragePath]);
      assert.equal(clinicBCleanup.error, null);

      const reimbursement = await createInsuranceClaim(clinicAId, userAId, {
        ...claimData,
        treatmentPlanId: null,
        preAuthorizationId: null,
        type: InsuranceClaimType.REIMBURSEMENT,
        treatmentDetails: "Synthetic reimbursement procedure",
        amountClaimed: "3000.00",
      });
      await createInsurancePayment(clinicAId, userAId, reimbursement.id, {
        kind: "PATIENT_PAYMENT",
        amount: "3000.00",
        paidAt: new Date("2099-01-10T12:00:00.000Z"),
        reference: `PAT-${randomUUID()}`,
        notes: "Synthetic patient payment.",
      });
      const reimbursementDocuments =
        await freshReader.insuranceDocument.findMany({
          where: { claimId: reimbursement.id, clinicId: clinicAId },
        });
      assert.equal(reimbursementDocuments.length, 3);
      for (const document of reimbursementDocuments) {
        await uploadAndVerifyInsuranceDocument(reimbursement.id, document.id);
      }
      await updateInsuranceClaimStatus(clinicAId, userAId, reimbursement.id, {
        status: InsuranceClaimStatus.SUBMITTED,
        approvedAmount: null,
        rejectionReason: null,
      });
      await updateInsuranceClaimStatus(clinicAId, userAId, reimbursement.id, {
        status: InsuranceClaimStatus.REJECTED,
        approvedAmount: null,
        rejectionReason: "Synthetic test rejection.",
      });
      await updateInsuranceClaimStatus(clinicAId, userAId, reimbursement.id, {
        status: InsuranceClaimStatus.SUBMITTED,
        approvedAmount: null,
        rejectionReason: null,
      });
      const resubmittedClaim =
        await freshReader.insuranceClaim.findUniqueOrThrow({
          where: { id: reimbursement.id },
          include: { payments: true },
        });
      assert.equal(resubmittedClaim.resubmissionCount, 1);
      assert.equal(resubmittedClaim.payments.length, 1);
      assert.equal(resubmittedClaim.payments[0].kind, "PATIENT_PAYMENT");
    },
  );

  await t.test(
    "staff memberships cannot use owner-only clinic permissions",
    async () => {
      assert.equal(
        await freshReader.clinicMembership.findUnique({
          where: {
            userId_clinicId: { userId: userBId, clinicId: clinicAId },
          },
        }),
        null,
        "A user from another clinic must not access this clinic before membership.",
      );
      assert.throws(
        () => authorizeClinicMembership(userBId, clinicAId, null),
        ClinicAccessDeniedError,
      );
      const email = env("DENTALFLOW_TEST_USER_B_EMAIL").toLowerCase();
      const invitationData = {
        clinicId: clinicAId,
        email,
        normalizedEmail: email,
        role: ClinicRole.STAFF,
        invitedByUserId: userAId,
      };
      const expired = await prisma.clinicInvitation.create({
        data: {
          ...invitationData,
          expiresAt: new Date(Date.now() - 60_000),
        },
      });
      await activatePendingClinicInvitations(userBId, email);
      assert.equal(
        await freshReader.clinicMembership.findUnique({
          where: {
            userId_clinicId: { userId: userBId, clinicId: clinicAId },
          },
        }),
        null,
      );
      assert.equal(
        (
          await freshReader.clinicInvitation.findUniqueOrThrow({
            where: { id: expired.id },
          })
        ).acceptedAt,
        null,
      );
      await prisma.clinicInvitation.update({
        where: { id: expired.id },
        data: { status: "REVOKED" },
      });
      const invitation = await prisma.clinicInvitation.create({
        data: {
          ...invitationData,
          expiresAt: new Date(Date.now() + 60 * 60_000),
        },
      });
      await activatePendingClinicInvitations(userBId, email.toUpperCase());
      const accepted = await freshReader.clinicInvitation.findUniqueOrThrow({
        where: { id: invitation.id },
      });
      assert.equal(accepted.status, "ACCEPTED");
      assert.ok(accepted.acceptedAt);
      const staffMembership =
        await freshReader.clinicMembership.findUniqueOrThrow({
          where: {
            userId_clinicId: { userId: userBId, clinicId: clinicAId },
          },
          select: { userId: true, clinicId: true, role: true, active: true },
        });
      const verifiedStaffMembership = authorizeClinicMembership(
        userBId,
        clinicAId,
        staffMembership,
      );

      assert.equal(
        authorizeClinicRole(verifiedStaffMembership, [
          ClinicRole.OWNER,
          ClinicRole.STAFF,
        ]).role,
        ClinicRole.STAFF,
      );
      assert.throws(
        () => authorizeClinicRole(verifiedStaffMembership, [ClinicRole.OWNER]),
        ClinicRoleDeniedError,
      );

      const storagePath = uploadedStoragePaths[0];
      assert.ok(
        storagePath,
        "A registered synthetic insurance file is required.",
      );
      assert.ok(storagePath.startsWith(clinicAId + "/"));
      const bucket = "dentalflow-insurance-private";
      const sessionBefore = await supabaseB.auth.getSession();
      assert.ok(!sessionBefore.error && sessionBefore.data.session);
      const staffRead = await supabaseB.storage
        .from(bucket)
        .download(storagePath);
      assert.equal(staffRead.error, null);
      assert.ok(
        staffRead.data,
        "Active staff must be able to read the fixture.",
      );
      const originalBytes = Buffer.from(await staffRead.data.arrayBuffer());
      assert.ok(originalBytes.length > 0);

      const accessBeforeSuspension = await readClinicAccessState(
        freshReader,
        clinicAId,
      );
      const subscriptionBeforeSuspension =
        await freshReader.clinicSubscription.findFirst({
          where: { clinicId: clinicAId },
          select: { id: true, status: true },
        });
      assert.ok(subscriptionBeforeSuspension);
      const suspension = await prisma.clinicAccessTransition.create({
        data: {
          clinicId: clinicAId,
          actorUserId: userAId,
          version: accessBeforeSuspension.version + 1,
          fromSuspended: accessBeforeSuspension.suspended,
          toSuspended: true,
          reason: "SECURITY",
        },
      });
      try {
        const suspendedRead = await supabaseA.storage
          .from(bucket)
          .download(storagePath);
        assert.ok(
          suspendedRead.error || !suspendedRead.data,
          "Suspension must revoke private Storage access in the existing authenticated session.",
        );
        const subscriptionWhileSuspended =
          await freshReader.clinicSubscription.findFirst({
            where: { clinicId: clinicAId },
            select: { id: true, status: true },
          });
        assert.deepEqual(
          subscriptionWhileSuspended,
          subscriptionBeforeSuspension,
        );
        await assert.rejects(
          prisma.clinicAccessTransition.deleteMany({
            where: { id: suspension.id },
          }),
        );
      } finally {
        await prisma.clinicAccessTransition.create({
          data: {
            clinicId: clinicAId,
            actorUserId: userAId,
            version: accessBeforeSuspension.version + 2,
            fromSuspended: true,
            toSuspended: false,
            reason: "RESOLVED",
          },
        });
      }
      const restoredOwnerRead = await supabaseA.storage
        .from(bucket)
        .download(storagePath);
      assert.equal(restoredOwnerRead.error, null);
      assert.ok(restoredOwnerRead.data);
      assert.deepEqual(
        await freshReader.clinicSubscription.findFirst({
          where: { clinicId: clinicAId },
          select: { id: true, status: true },
        }),
        subscriptionBeforeSuspension,
        "Suspension and reactivation must preserve the subscription.",
      );

      const revokedAt = new Date();
      const revokeResult = await prisma.clinicMembership.updateMany({
        where: {
          userId: userBId,
          clinicId: clinicAId,
          role: ClinicRole.STAFF,
          revokedAt: null,
        },
        data: { revokedAt },
      });
      assert.equal(revokeResult.count, 1);

      const revokedMembership =
        await freshReader.clinicMembership.findUniqueOrThrow({
          where: {
            userId_clinicId: { userId: userBId, clinicId: clinicAId },
          },
          select: {
            userId: true,
            clinicId: true,
            role: true,
            active: true,
            revokedAt: true,
          },
        });
      assert.ok(revokedMembership.revokedAt);
      await activatePendingClinicInvitations(userBId, email);
      const replayed = await freshReader.clinicMembership.findUniqueOrThrow({
        where: {
          userId_clinicId: { userId: userBId, clinicId: clinicAId },
        },
      });
      assert.deepEqual(replayed.revokedAt, revokedMembership.revokedAt);
      assert.equal(
        (
          await freshReader.clinicInvitation.findUniqueOrThrow({
            where: { id: invitation.id },
          })
        ).acceptedAt?.getTime(),
        accepted.acceptedAt.getTime(),
      );
      assert.throws(
        () => authorizeClinicMembership(userBId, clinicAId, revokedMembership),
        ClinicAccessDeniedError,
        "A revoked membership must remain auditable but lose access immediately.",
      );

      // Do not sign out, sign in again, or refresh the revoked staff session.
      const denied = await supabaseB.storage.from(bucket).download(storagePath);
      assert.ok(
        denied.error && !denied.data,
        "Revoked staff must not read private insurance files with an existing session.",
      );
      const sessionAfter = await supabaseB.auth.getSession();
      assert.ok(
        !sessionAfter.error &&
          sessionAfter.data.session?.access_token ===
            sessionBefore.data.session.access_token,
        "The test must exercise the same pre-revocation session.",
      );
      const ownerRead = await supabaseA.storage
        .from(bucket)
        .download(storagePath);
      assert.equal(ownerRead.error, null);
      assert.ok(ownerRead.data);
      assert.deepEqual(
        Buffer.from(await ownerRead.data.arrayBuffer()),
        originalBytes,
      );
      const otherMembership = await freshReader.clinicMembership.findUnique({
        where: {
          userId_clinicId: { userId: userBId, clinicId: clinicBId },
        },
      });
      assert.equal(
        authorizeClinicMembership(userBId, clinicBId, otherMembership).role,
        ClinicRole.OWNER,
        "Revocation must not remove access to a separate owned clinic.",
      );
    },
  );

  await t.test(
    "cashbook day-close history remains scoped to its owning clinic",
    async () => {
      const businessDate = new Date("2026-11-27T00:00:00.000Z");
      const closeA = await prisma.cashRegisterClose.create({
        data: {
          clinicId: clinicAId,
          closedByUserId: userAId,
          businessDate,
          openingCash: "1000.00",
          cashCollections: "500.00",
          cashRefunds: "50.00",
          cashExpenses: "200.00",
          expectedCash: "1250.00",
          countedCash: "1240.00",
          cashVariance: "-10.00",
          notes: "Synthetic Clinic A cashbook close.",
        },
      });
      const closeB = await prisma.cashRegisterClose.create({
        data: {
          clinicId: clinicBId,
          closedByUserId: userBId,
          businessDate,
          openingCash: "2000.00",
          cashCollections: "900.00",
          cashRefunds: "25.00",
          cashExpenses: "300.00",
          expectedCash: "2575.00",
          countedCash: "2580.00",
          cashVariance: "5.00",
          notes: "Synthetic Clinic B cashbook close.",
        },
      });

      const [closesForA, closesForB] = await Promise.all([
        freshReader.cashRegisterClose.findMany({
          where: { clinicId: clinicAId },
          orderBy: [{ businessDate: "desc" }],
          take: 30,
          select: {
            id: true,
            businessDate: true,
            openingCash: true,
            cashCollections: true,
            cashRefunds: true,
            cashExpenses: true,
            expectedCash: true,
            countedCash: true,
            cashVariance: true,
            upiCollections: true,
            cardCollections: true,
            bankTransferCollections: true,
            otherCollections: true,
            closedAt: true,
          },
        }),
        freshReader.cashRegisterClose.findMany({
          where: { clinicId: clinicBId },
          orderBy: [{ businessDate: "desc" }],
          take: 30,
          select: {
            id: true,
            businessDate: true,
            openingCash: true,
            cashCollections: true,
            cashRefunds: true,
            cashExpenses: true,
            expectedCash: true,
            countedCash: true,
            cashVariance: true,
            upiCollections: true,
            cardCollections: true,
            bankTransferCollections: true,
            otherCollections: true,
            closedAt: true,
          },
        }),
      ]);

      assert.ok(closesForA.some((close) => close.id === closeA.id));
      assert.ok(
        !closesForA.some((close) => close.id === closeB.id),
        "Clinic A's cashbook history must not expose Clinic B's close.",
      );
      assert.ok(closesForB.some((close) => close.id === closeB.id));
      assert.ok(
        !closesForB.some((close) => close.id === closeA.id),
        "Clinic B's cashbook history must not expose Clinic A's close.",
      );
      assert.equal(
        Number(
          closesForA.find((close) => close.id === closeA.id)?.expectedCash,
        ),
        1250,
      );
      assert.equal(
        Number(
          closesForB.find((close) => close.id === closeB.id)?.expectedCash,
        ),
        2575,
      );

      const { data: clinicAVisibleClose, error: clinicAVisibleCloseError } =
        await supabaseB
          .from("cash_register_closes")
          .select("id")
          .eq("id", closeA.id);
      assert.ok(
        clinicAVisibleCloseError || !clinicAVisibleClose?.length,
        "Clinic B's authenticated browser client must not read Clinic A's cashbook close.",
      );
      const { error: clinicBOwnCloseError } = await supabaseB
        .from("cash_register_closes")
        .select("id")
        .eq("id", closeB.id);
      assert.equal(
        clinicBOwnCloseError?.code,
        "42501",
        "Authenticated clients must not read cashbook records through the Data API.",
      );
    },
  );

  await t.test(
    "vendor bill payments remain scoped to their owning clinic",
    async () => {
      const billDate = new Date("2026-11-01T00:00:00.000Z");
      const dueDate = new Date("2026-11-30T00:00:00.000Z");
      const billA = await prisma.vendorBill.create({
        data: {
          clinicId: clinicAId,
          recordedByUserId: userAId,
          vendorName: `${marker} Vendor A`,
          invoiceNumber: randomUUID(),
          description: "Synthetic vendor bill A",
          category: "Dental supplies",
          billDate,
          dueDate,
          amount: "500.00",
          status: VendorBillStatus.OPEN,
        },
      });
      const billB = await prisma.vendorBill.create({
        data: {
          clinicId: clinicBId,
          recordedByUserId: userBId,
          vendorName: `${marker} Vendor B`,
          invoiceNumber: randomUUID(),
          description: "Synthetic vendor bill B",
          category: "Dental supplies",
          billDate,
          dueDate,
          amount: "800.00",
          status: VendorBillStatus.OPEN,
        },
      });
      await prisma.vendorBillPayment.createMany({
        data: [
          {
            clinicId: clinicAId,
            billId: billA.id,
            recordedByUserId: userAId,
            amount: "125.00",
            paymentMethod: PaymentMethod.CASH,
          },
          {
            clinicId: clinicBId,
            billId: billB.id,
            recordedByUserId: userBId,
            amount: "275.00",
            paymentMethod: PaymentMethod.CASH,
          },
        ],
      });

      const [paymentsForA, paymentsForB, crossClinicA, crossClinicB] =
        await Promise.all([
          freshReader.vendorBillPayment.aggregate({
            where: { clinicId: clinicAId, billId: billA.id },
            _sum: { amount: true },
          }),
          freshReader.vendorBillPayment.aggregate({
            where: { clinicId: clinicBId, billId: billB.id },
            _sum: { amount: true },
          }),
          freshReader.vendorBillPayment.aggregate({
            where: { clinicId: clinicAId, billId: billB.id },
            _sum: { amount: true },
          }),
          freshReader.vendorBillPayment.aggregate({
            where: { clinicId: clinicBId, billId: billA.id },
            _sum: { amount: true },
          }),
        ]);

      assert.equal(Number(paymentsForA._sum.amount ?? 0), 125);
      assert.equal(Number(paymentsForB._sum.amount ?? 0), 275);
      assert.equal(Number(crossClinicA._sum.amount ?? 0), 0);
      assert.equal(Number(crossClinicB._sum.amount ?? 0), 0);

      const [listedBillsA, listedBillsB] = await Promise.all([
        freshReader.vendorBill.findMany({
          where: {
            clinicId: clinicAId,
            status: { not: VendorBillStatus.VOID },
          },
          select: {
            id: true,
            payments: { select: { amount: true } },
          },
        }),
        freshReader.vendorBill.findMany({
          where: {
            clinicId: clinicBId,
            status: { not: VendorBillStatus.VOID },
          },
          select: {
            id: true,
            payments: { select: { amount: true } },
          },
        }),
      ]);
      assert.ok(listedBillsA.some((bill) => bill.id === billA.id));
      assert.ok(!listedBillsA.some((bill) => bill.id === billB.id));
      assert.ok(listedBillsB.some((bill) => bill.id === billB.id));
      assert.ok(!listedBillsB.some((bill) => bill.id === billA.id));
      assert.equal(
        Number(
          listedBillsA.find((bill) => bill.id === billA.id)?.payments[0]
            ?.amount ?? 0,
        ),
        125,
      );
      assert.equal(
        Number(
          listedBillsB.find((bill) => bill.id === billB.id)?.payments[0]
            ?.amount ?? 0,
        ),
        275,
      );

      const { data: clinicAVisibleBill, error: clinicAVisibleBillError } =
        await supabaseB.from("vendor_bills").select("id").eq("id", billA.id);
      assert.ok(
        clinicAVisibleBillError || !clinicAVisibleBill?.length,
        "Clinic B's authenticated browser client must not read Clinic A's vendor bill.",
      );
      const {
        data: clinicAVisibleBillPayment,
        error: clinicAVisibleBillPaymentError,
      } = await supabaseB
        .from("vendor_bill_payments")
        .select("id")
        .eq("billId", billA.id);
      assert.ok(
        clinicAVisibleBillPaymentError || !clinicAVisibleBillPayment?.length,
        "Clinic B's authenticated browser client must not read Clinic A's vendor bill payments.",
      );
      const { error: clinicBOwnBillError } = await supabaseB
        .from("vendor_bills")
        .select("id")
        .eq("id", billB.id);
      assert.equal(
        clinicBOwnBillError?.code,
        "42501",
        "Authenticated clients must not read vendor bills through the Data API.",
      );
      const { error: clinicBOwnBillPaymentError } = await supabaseB
        .from("vendor_bill_payments")
        .select("id")
        .eq("billId", billB.id);
      assert.equal(
        clinicBOwnBillPaymentError?.code,
        "42501",
        "Authenticated clients must not read vendor bill payments through the Data API.",
      );
    },
  );

  await t.test(
    "clinic data tables deny Supabase Data API privileges to every API role",
    async () => {
      const access = await freshReader.$queryRaw<
        Array<{
          tableName: string;
          rowLevelSecurity: boolean;
          roleName: string;
          canSelect: boolean;
          canInsert: boolean;
          canUpdate: boolean;
          canDelete: boolean;
          canTruncate: boolean;
          canReference: boolean;
          canTrigger: boolean;
        }>
      >`
        WITH expected_tables(table_name) AS (
          SELECT unnest(ARRAY[
            '_prisma_migrations',
            'appointment_requests',
            'appointments',
            'billing_notification_deliveries',
            'billing_notification_scan_checkpoint',
            'billing_plan_versions',
            'billing_payments',
            'billing_trial_claims',
            'billing_webhook_events',
            'cash_register_closes',
            'clinic_dentists',
            'clinic_equipment',
            'clinic_expenses',
            'clinic_groups',
            'clinic_invitations',
            'clinic_access_transitions',
            'clinic_memberships',
            'clinic_permission_grants',
            'clinic_staff_attendance',
            'clinic_staff_audits',
            'clinic_staff_leave_requests',
            'clinic_staff_profiles',
            'clinic_subscriptions',
            'clinics',
            'dental_clinical_record_audits',
            'dental_clinical_record_findings',
            'dental_clinical_records',
            'dental_lab_orders',
            'dental_lab_partners',
            'dentist_payout_payments',
            'dentist_payouts',
            'digital_prescription_audits',
            'digital_prescription_medicines',
            'digital_prescriptions',
            'equipment_maintenance_records',
            'infection_control_logs',
            'instrument_pouches',
            'insurance_activities',
            'insurance_claims',
            'insurance_document_storage_cleanup',
            'insurance_documents',
            'insurance_payments',
            'insurance_policies',
            'insurance_pre_authorizations',
            'insurance_providers',
            'inventory_batches',
            'inventory_items',
            'inventory_purchase_order_lines',
            'inventory_purchase_orders',
            'inventory_suppliers',
            'inventory_transactions',
            'message_logs',
            'message_templates',
            'odontogram_entries',
            'patient_appointment_cancellation_requests',
            'patient_data_export_audits',
            'patient_lead_activities',
            'patient_leads',
            'patients',
            'platform_campaign_revisions',
            'platform_coupon_drafts',
            'platform_coupons',
            'platform_coupon_redemptions',
            'platform_coupon_redemption_transitions',
            'platform_feature_flag_transitions',
            'platform_operator_audits',
            'platform_operator_grants',
            'prescription_medicine_catalogue_items',
            'preventive_recalls',
            'sterilisation_cycles',
            'notification_read_receipts',
            'support_ticket_transitions',
            'support_ticket_replies',
            'support_tickets',
            'treatment_catalogue_items',
            'treatment_chairs',
            'treatment_estimate_audits',
            'treatment_estimate_lines',
            'treatment_estimates',
            'treatment_financial_entries',
            'treatment_plans',
            'treatment_visits',
            'user_profiles',
            'vendor_bill_payments',
            'vendor_bills'
          ]::text[])
        ),
        api_roles(role_name) AS (
          VALUES ('anon'), ('authenticated'), ('service_role')
        )
        SELECT
          expected_tables.table_name AS "tableName",
          c.relrowsecurity AS "rowLevelSecurity",
          api_roles.role_name AS "roleName",
          has_table_privilege(api_roles.role_name, c.oid, 'SELECT') AS "canSelect",
          has_table_privilege(api_roles.role_name, c.oid, 'INSERT') AS "canInsert",
          has_table_privilege(api_roles.role_name, c.oid, 'UPDATE') AS "canUpdate",
          has_table_privilege(api_roles.role_name, c.oid, 'DELETE') AS "canDelete",
          has_table_privilege(api_roles.role_name, c.oid, 'TRUNCATE') AS "canTruncate",
          has_table_privilege(api_roles.role_name, c.oid, 'REFERENCES') AS "canReference",
          has_table_privilege(api_roles.role_name, c.oid, 'TRIGGER') AS "canTrigger"
        FROM expected_tables
        JOIN pg_class c ON c.relname = expected_tables.table_name
        JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
        CROSS JOIN api_roles
        ORDER BY expected_tables.table_name, api_roles.role_name
      `;

      assert.equal(
        access.length,
        85 * 3,
        "Every RLS-protected table must be checked against anon, authenticated, and service_role.",
      );
      for (const table of access) {
        assert.equal(
          table.rowLevelSecurity,
          true,
          `RLS must remain enabled for public.${table.tableName}.`,
        );
        assert.deepEqual(
          {
            select: table.canSelect,
            insert: table.canInsert,
            update: table.canUpdate,
            delete: table.canDelete,
            truncate: table.canTruncate,
            references: table.canReference,
            trigger: table.canTrigger,
          },
          {
            select: false,
            insert: false,
            update: false,
            delete: false,
            truncate: false,
            references: false,
            trigger: false,
          },
          `Supabase Data API role ${table.roleName} must have no table privileges on public.${table.tableName}.`,
        );
      }
    },
  );

  await t.test(
    "insurance Storage authorizer stays private and least-privilege",
    async () => {
      const [authorizerAccess] = await freshReader.$queryRaw<
        Array<{
          anonSchemaUsage: boolean;
          authenticatedSchemaUsage: boolean;
          serviceRoleSchemaUsage: boolean;
          anonCanExecute: boolean;
          authenticatedCanExecute: boolean;
          serviceRoleCanExecute: boolean;
          publicRpcExists: boolean;
        }>
      >`
        SELECT
          has_schema_privilege('anon', 'private', 'USAGE') AS "anonSchemaUsage",
          has_schema_privilege('authenticated', 'private', 'USAGE') AS "authenticatedSchemaUsage",
          has_schema_privilege('service_role', 'private', 'USAGE') AS "serviceRoleSchemaUsage",
          COALESCE((
            SELECT has_function_privilege('anon', proc.oid, 'EXECUTE')
            FROM pg_proc proc
            JOIN pg_namespace ns ON ns.oid = proc.pronamespace
            WHERE ns.nspname = 'private'
              AND proc.proname = 'can_access_insurance_storage_object'
          ), false) AS "anonCanExecute",
          COALESCE((
            SELECT has_function_privilege('authenticated', proc.oid, 'EXECUTE')
            FROM pg_proc proc
            JOIN pg_namespace ns ON ns.oid = proc.pronamespace
            WHERE ns.nspname = 'private'
              AND proc.proname = 'can_access_insurance_storage_object'
          ), false) AS "authenticatedCanExecute",
          COALESCE((
            SELECT has_function_privilege('service_role', proc.oid, 'EXECUTE')
            FROM pg_proc proc
            JOIN pg_namespace ns ON ns.oid = proc.pronamespace
            WHERE ns.nspname = 'private'
              AND proc.proname = 'can_access_insurance_storage_object'
          ), false) AS "serviceRoleCanExecute",
          EXISTS (
            SELECT 1
            FROM pg_proc proc
            JOIN pg_namespace ns ON ns.oid = proc.pronamespace
            WHERE ns.nspname = 'public'
              AND proc.proname = 'can_access_insurance_storage_object'
          ) AS "publicRpcExists"
      `;

      assert.deepEqual(authorizerAccess, {
        anonSchemaUsage: false,
        authenticatedSchemaUsage: true,
        serviceRoleSchemaUsage: false,
        anonCanExecute: false,
        authenticatedCanExecute: true,
        serviceRoleCanExecute: false,
        publicRpcExists: false,
      });

      const [definition] = await freshReader.$queryRaw<
        Array<{
          securityDefiner: boolean;
          stable: boolean;
          emptySearchPath: boolean;
        }>
      >`
        SELECT proc.prosecdef AS "securityDefiner",
          proc.provolatile = 's' AS "stable",
          COALESCE('search_path=""' = ANY(proc.proconfig), false)
            AS "emptySearchPath"
        FROM pg_proc proc
        JOIN pg_namespace ns ON ns.oid = proc.pronamespace
        WHERE ns.nspname = 'private'
          AND proc.proname = 'can_access_insurance_storage_object'
      `;
      assert.deepEqual(definition, {
        securityDefiner: true,
        stable: true,
        emptySearchPath: true,
      });

      const [bucket] = await freshReader.$queryRaw<Array<{ public: boolean }>>`
        SELECT public FROM storage.buckets
        WHERE id = 'dentalflow-insurance-private'
      `;
      assert.deepEqual(bucket, { public: false });

      const policies = await freshReader.$queryRaw<
        Array<{
          name: string;
          command: string;
          roles: string;
          predicate: string | null;
          check: string | null;
        }>
      >`
        SELECT policyname AS name, cmd AS command, roles::text AS roles,
          qual AS predicate, with_check AS check
        FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects'
          AND policyname IN (
            'insurance_documents_private_read',
            'insurance_documents_private_upload',
            'insurance_documents_private_cleanup'
          )
        ORDER BY policyname
      `;
      assert.equal(policies.length, 3);
      for (const [policy, command, mode] of [
        [policies[0], "DELETE", "delete"],
        [policies[1], "SELECT", "read"],
        [policies[2], "INSERT", "upload"],
      ] as const) {
        assert.equal(policy.command, command);
        assert.equal(policy.roles, "{authenticated}");
        const expression =
          command === "INSERT" ? policy.check : policy.predicate;
        assert.ok(expression);
        assert.match(expression, /dentalflow-insurance-private/);
        assert.match(
          expression,
          /private\.can_access_insurance_storage_object\(/,
        );
        assert.ok(expression.includes("'" + mode + "'"));
        assert.equal(
          command === "INSERT" ? policy.predicate : policy.check,
          null,
        );
      }

      const directRpc = await supabaseA
        .schema("private")
        .rpc("can_access_insurance_storage_object", {
          object_name:
            "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000000.pdf",
          access_mode: "read",
        });
      assert.equal(
        directRpc.error?.code,
        "PGRST106",
        "The private Storage authorizer must not be exposed through the authenticated Data API.",
      );
    },
  );

  await t.test(
    "composite tenant foreign keys reject cross-clinic links",
    async () => {
      const isForeignKeyViolation = (error: unknown): boolean =>
        error instanceof Error && "code" in error && error.code === "P2003";

      const dentistA = await prisma.clinicDentist.create({
        data: { clinicId: clinicAId, name: `${marker} Dentist A` },
      });
      const dentistB = await prisma.clinicDentist.create({
        data: { clinicId: clinicBId, name: `${marker} Dentist B` },
      });
      const payoutA = await prisma.dentistPayout.create({
        data: {
          clinicId: clinicAId,
          dentistId: dentistA.id,
          recordedByUserId: userAId,
          periodStart: new Date("2026-10-01T00:00:00.000Z"),
          periodEnd: new Date("2026-10-31T00:00:00.000Z"),
          description: "Synthetic Clinic A payout",
          amount: "300.00",
        },
      });
      const payoutB = await prisma.dentistPayout.create({
        data: {
          clinicId: clinicBId,
          dentistId: dentistB.id,
          recordedByUserId: userBId,
          periodStart: new Date("2026-10-01T00:00:00.000Z"),
          periodEnd: new Date("2026-10-31T00:00:00.000Z"),
          description: "Synthetic Clinic B payout",
          amount: "400.00",
        },
      });
      const payoutPaymentIdempotencyKey = randomUUID();
      await prisma.dentistPayoutPayment.create({
        data: {
          clinicId: clinicAId,
          payoutId: payoutA.id,
          recordedByUserId: userAId,
          idempotencyKey: payoutPaymentIdempotencyKey,
          amount: "100.00",
          paymentMethod: PaymentMethod.CASH,
          paidAt: new Date("2026-10-15T12:00:00.000Z"),
        },
      });
      await prisma.dentistPayoutPayment.create({
        data: {
          clinicId: clinicBId,
          payoutId: payoutB.id,
          recordedByUserId: userBId,
          idempotencyKey: payoutPaymentIdempotencyKey,
          amount: "100.00",
          paymentMethod: PaymentMethod.CASH,
          paidAt: new Date("2026-10-15T12:00:00.000Z"),
        },
      });
      await assert.rejects(
        prisma.dentistPayoutPayment.create({
          data: {
            clinicId: clinicAId,
            payoutId: payoutA.id,
            recordedByUserId: userAId,
            idempotencyKey: payoutPaymentIdempotencyKey,
            amount: "100.00",
            paymentMethod: PaymentMethod.CASH,
            paidAt: new Date("2026-10-15T12:00:00.000Z"),
          },
        }),
        (error: unknown) =>
          error instanceof Error && "code" in error && error.code === "P2002",
      );
      await assert.rejects(
        prisma.dentistPayout.create({
          data: {
            clinicId: clinicAId,
            dentistId: dentistB.id,
            recordedByUserId: userAId,
            periodStart: new Date("2026-11-01T00:00:00.000Z"),
            periodEnd: new Date("2026-11-30T00:00:00.000Z"),
            description: "Cross-clinic dentist payout must fail",
            amount: "50.00",
          },
        }),
        isForeignKeyViolation,
      );
      await assert.rejects(
        prisma.dentistPayoutPayment.create({
          data: {
            clinicId: clinicAId,
            payoutId: payoutB.id,
            recordedByUserId: userAId,
            amount: "50.00",
            paymentMethod: PaymentMethod.CASH,
            paidAt: new Date("2026-10-16T12:00:00.000Z"),
          },
        }),
        isForeignKeyViolation,
      );

      const billA = await prisma.vendorBill.create({
        data: {
          clinicId: clinicAId,
          recordedByUserId: userAId,
          vendorName: `${marker} Vendor A`,
          invoiceNumber: randomUUID(),
          description: "Synthetic Clinic A bill",
          category: "Supplies",
          billDate: new Date("2026-10-01T00:00:00.000Z"),
          dueDate: new Date("2026-10-31T00:00:00.000Z"),
          amount: "200.00",
        },
      });
      const billB = await prisma.vendorBill.create({
        data: {
          clinicId: clinicBId,
          recordedByUserId: userBId,
          vendorName: `${marker} Vendor B`,
          invoiceNumber: randomUUID(),
          description: "Synthetic Clinic B bill",
          category: "Supplies",
          billDate: new Date("2026-10-01T00:00:00.000Z"),
          dueDate: new Date("2026-10-31T00:00:00.000Z"),
          amount: "250.00",
        },
      });
      await prisma.vendorBillPayment.create({
        data: {
          clinicId: clinicAId,
          billId: billA.id,
          recordedByUserId: userAId,
          amount: "25.00",
          paymentMethod: PaymentMethod.CASH,
        },
      });
      await assert.rejects(
        prisma.vendorBillPayment.create({
          data: {
            clinicId: clinicAId,
            billId: billB.id,
            recordedByUserId: userAId,
            amount: "25.00",
            paymentMethod: PaymentMethod.CASH,
          },
        }),
        isForeignKeyViolation,
      );

      const supplierA = await prisma.inventorySupplier.create({
        data: { clinicId: clinicAId, name: `${marker} Supplier A` },
      });
      const supplierB = await prisma.inventorySupplier.create({
        data: { clinicId: clinicBId, name: `${marker} Supplier B` },
      });
      const itemA = await prisma.inventoryItem.create({
        data: { clinicId: clinicAId, name: `${marker} Item A` },
      });
      const itemB = await prisma.inventoryItem.create({
        data: { clinicId: clinicBId, name: `${marker} Item B` },
      });
      const orderA = await prisma.inventoryPurchaseOrder.create({
        data: {
          clinicId: clinicAId,
          supplierId: supplierA.id,
          orderNumber: `A-${randomUUID()}`,
        },
      });
      await assert.rejects(
        prisma.inventoryPurchaseOrder.create({
          data: {
            clinicId: clinicAId,
            supplierId: supplierB.id,
            orderNumber: `A-${randomUUID()}`,
          },
        }),
        isForeignKeyViolation,
      );
      await prisma.inventoryPurchaseOrderLine.create({
        data: {
          clinicId: clinicAId,
          orderId: orderA.id,
          itemId: itemA.id,
          quantityOrdered: "10.000",
          unitCost: "2.50",
        },
      });
      await assert.rejects(
        prisma.inventoryPurchaseOrderLine.create({
          data: {
            clinicId: clinicAId,
            orderId: orderA.id,
            itemId: itemB.id,
            quantityOrdered: "1.000",
            unitCost: "2.50",
          },
        }),
        isForeignKeyViolation,
      );
      await prisma.inventoryBatch.create({
        data: {
          clinicId: clinicAId,
          itemId: itemA.id,
          supplierId: supplierA.id,
          batchNumber: `${marker}-A-VALID`,
          quantityReceived: "10.000",
          quantityRemaining: "10.000",
        },
      });
      await assert.rejects(
        prisma.inventoryBatch.create({
          data: {
            clinicId: clinicAId,
            itemId: itemA.id,
            supplierId: supplierB.id,
            batchNumber: `${marker}-A-CROSS-SUPPLIER`,
            quantityReceived: "1.000",
            quantityRemaining: "1.000",
          },
        }),
        isForeignKeyViolation,
      );
      await assert.rejects(
        prisma.inventoryBatch.create({
          data: {
            clinicId: clinicAId,
            itemId: itemB.id,
            supplierId: supplierA.id,
            batchNumber: `${marker}-A-CROSS-ITEM`,
            quantityReceived: "1.000",
            quantityRemaining: "1.000",
          },
        }),
        isForeignKeyViolation,
      );
      await prisma.inventoryTransaction.create({
        data: {
          clinicId: clinicAId,
          itemId: itemA.id,
          actorUserId: userAId,
          type: "STOCK_IN",
          quantity: "1.000",
        },
      });
      await assert.rejects(
        prisma.inventoryTransaction.create({
          data: {
            clinicId: clinicAId,
            itemId: itemB.id,
            actorUserId: userAId,
            type: "STOCK_IN",
            quantity: "1.000",
          },
        }),
        isForeignKeyViolation,
      );
    },
  );

  await t.test(
    "three clinics isolate records and exports in all six directions",
    exerciseThreeClinics,
  );

  await t.test(
    "synthetic Supabase Auth session can be signed out",
    async () => {
      const authenticated = await supabaseB.auth.getUser();
      assert.equal(authenticated.data.user?.id, userBId);

      const signOutResult = await supabaseB.auth.signOut();
      assert.equal(signOutResult.error, null);

      const signedOut = await supabaseB.auth.getUser();
      assert.equal(signedOut.data.user, null);
    },
  );
});
