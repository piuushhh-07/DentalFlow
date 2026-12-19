import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";

const actionInventory = {
  "src/features/appointments/actions.ts": [
    "createScheduleResourceAction",
    "renameScheduleResourceAction",
    "setScheduleResourceActiveAction",
    "createPublicBookingRequestAction",
    "updatePublicBookingEnabledAction",
    "approveAppointmentRequestAction",
    "rejectAppointmentRequestAction",
    "createAppointmentAction",
    "updateAppointmentAction",
    "updateAppointmentStatusAction",
    "loadAppointmentOptionsAction",
  ],
  "src/features/auth/actions.ts": [
    "inviteClinicStaffAction",
    "removeClinicStaffAction",
    "revokeClinicInvitationAction",
  ],
  "src/features/auth/password-recovery-actions.ts": [
    "requestPasswordRecovery",
    "resetRecoveredPassword",
  ],
  "src/features/auth/register-owner-action.ts": [
    "registerClinicOwner",
    "resendOwnerVerification",
  ],
  "src/features/auth/sign-in-action.ts": ["signIn"],
  "src/features/auth/sign-out-action.ts": ["signOut"],
  "src/features/billing/actions.ts": [
    "startBillingCheckoutAction",
    "startBillingTrialAction",
    "refreshTrialAuthorizationAction",
    "cancelBillingSubscriptionAction",
    "scheduleBillingPlanChangeAction",
  ],
  "src/features/clinic-groups/actions.ts": [
    "createClinicGroup",
    "addClinicGroupBranch",
    "removeClinicGroupBranch",
    "dissolveClinicGroup",
  ],
  "src/features/clinic-settings/actions.ts": ["updateClinicProfile"],
  "src/features/clinical-records/actions.ts": [
    "saveDentalClinicalRecordAction",
  ],
  "src/features/dental-lab/actions.ts": [
    "createDentalLabPartner",
    "createDentalLabOrder",
    "updateDentalLabOrderStatus",
  ],
  "src/features/equipment/actions.ts": [
    "createClinicEquipment",
    "recordEquipmentMaintenance",
    "updateClinicEquipmentStatus",
  ],
  "src/features/estimates/actions.ts": [
    "createTreatmentEstimateAction",
    "transitionTreatmentEstimateAction",
  ],
  "src/features/expenses/actions.ts": ["createClinicExpense"],
  "src/features/finance/actions.ts": ["closeCashRegister"],
  "src/features/insurance/actions.ts": [
    "createInsuranceProviderAction",
    "updateInsuranceProviderAction",
    "archiveInsuranceProviderAction",
    "createInsurancePolicyAction",
    "createInsuranceClaimAction",
    "updateInsuranceClaimDetailsAction",
    "updateInsuranceClaimStatusAction",
    "scheduleInsuranceFollowUpAction",
    "createInsurancePaymentAction",
    "createInsurancePreAuthorizationAction",
    "updateInsurancePreAuthorizationStatusAction",
    "createInsuranceDocumentRequirementAction",
    "registerInsuranceDocumentUploadAction",
    "authorizeInsuranceDocumentUploadAction",
    "completeInsuranceDocumentStorageCleanupAction",
    "updateInsuranceDocumentStatusAction",
    "getInsuranceDocumentPathAction",
  ],
  "src/features/inventory/actions.ts": [
    "createInventoryItem",
    "recordInventoryMovement",
  ],
  "src/features/leads/actions.ts": [
    "createPatientLead",
    "updatePatientLead",
    "convertPatientLeadToPatient",
    "addPatientLeadActivity",
  ],
  "src/features/messages/actions.ts": [
    "saveWhatsAppReminderTemplate",
    "updateAutomatedWhatsAppAction",
    "recordManuallySentWhatsAppReminder",
  ],
  "src/features/odontogram/actions.ts": ["recordOdontogramEntry"],
  "src/features/notifications/actions.ts": ["markNotificationsRead"],
  "src/features/onboarding/actions.ts": ["createClinic"],
  "src/features/patients/actions.ts": [
    "createPatient",
    "updatePatient",
    "deletePatient",
    "archivePatient",
    "restorePatient",
    "requestPatientPortalMagicLink",
    "signOutPatientPortal",
  ],
  "src/features/prescriptions/actions.ts": ["createDigitalPrescriptionAction"],
  "src/features/recalls/actions.ts": [
    "createRecall",
    "updateRecall",
    "rescheduleRecall",
    "updateRecallStatus",
  ],
  "src/features/sterilisation/actions.ts": [
    "createSterilisationCycle",
    "recordSterilisationCycleResult",
    "createInstrumentPouch",
    "updateInstrumentPouchStatus",
    "createInfectionControlLog",
  ],
  "src/features/platform-admin/operator-actions.ts": [
    "enrollOperator",
    "signInOperator",
    "signOutOperator",
    "verifyOperator",
  ],
  "src/features/platform-admin/clinic-access-actions.ts": [
    "changeClinicAccess",
  ],
  "src/features/platform-admin/clinic-feature-flag-actions.ts": [
    "changeClinicFeatureFlag",
  ],
  "src/features/platform-admin/coupon-draft-actions.ts": [
    "activateCouponDraftAction",
    "saveCouponDraftAction",
    "retireCouponDraftAction",
  ],
  "src/features/platform-admin/platform-campaign-actions.ts": [
    "createPlatformCampaignAction",
    "cancelPlatformCampaignAction",
  ],
  "src/features/platform-admin/support-actions.ts": [
    "updateSupportTicketStatus",
    "addSupportTicketReply",
  ],
  "src/features/support/actions.ts": [
    "submitSupportTicket",
    "submitSupportTicketReply",
  ],
  "src/features/team/actions.ts": [
    "changeClinicMemberRole",
    "removeClinicMember",
  ],
  "src/features/treatments/actions.ts": [
    "createTreatmentPlan",
    "updateTreatmentPlan",
    "updateTreatmentVisitStatus",
    "rescheduleTreatmentVisit",
    "cancelTreatmentPlan",
    "recordFinancialEntry",
    "saveTreatmentCatalogueItem",
    "setTreatmentCatalogueStatus",
    "updateTreatmentPlanFinancialDetails",
  ],
  "src/features/team/attendance-actions.ts": ["saveStaffAttendance"],
  "src/features/team/staff-leave-actions.ts": [
    "createStaffLeaveRequest",
    "reviewStaffLeaveRequest",
  ],
  "src/features/clinic-settings/working-hours-actions.ts": [
    "saveClinicWorkingHours",
  ],
  "src/features/finance/payables-actions.ts": [
    "createVendorBill",
    "recordVendorBillPayment",
  ],
  "src/features/finance/dentist-payout-actions.ts": [
    "createDentistPayout",
    "recordDentistPayoutPayment",
  ],
  "src/features/inventory/procurement-actions.ts": [
    "createInventorySupplier",
    "createInventoryPurchaseOrder",
    "receiveInventoryPurchaseOrderLine",
    "returnInventoryBatchToSupplier",
  ],
  "src/features/appointments/patient-cancellation-actions.ts": [
    "requestPatientAppointmentCancellation",
    "reviewPatientAppointmentCancellationRequest",
  ],
} as const;

const nonClinicAccess = {
  "src/features/platform-admin/operator-actions.ts:signInOperator":
    "operator-login",
  "src/features/platform-admin/operator-actions.ts:enrollOperator":
    "operator-factor",
  "src/features/platform-admin/operator-actions.ts:verifyOperator":
    "operator-factor",
  "src/features/platform-admin/operator-actions.ts:signOutOperator":
    "operator-logout",
  "src/features/platform-admin/support-actions.ts:updateSupportTicketStatus":
    "platform-support",
  "src/features/platform-admin/support-actions.ts:addSupportTicketReply":
    "platform-support",
  "src/features/platform-admin/coupon-draft-actions.ts:activateCouponDraftAction":
    "platform-coupon-drafts",
  "src/features/platform-admin/clinic-access-actions.ts:changeClinicAccess":
    "platform-clinic-access",
  "src/features/platform-admin/clinic-feature-flag-actions.ts:changeClinicFeatureFlag":
    "platform-feature-flags",
  "src/features/platform-admin/coupon-draft-actions.ts:saveCouponDraftAction":
    "platform-coupon-drafts",
  "src/features/platform-admin/coupon-draft-actions.ts:retireCouponDraftAction":
    "platform-coupon-drafts",
  "src/features/platform-admin/platform-campaign-actions.ts:createPlatformCampaignAction":
    "platform-campaigns",
  "src/features/platform-admin/platform-campaign-actions.ts:cancelPlatformCampaignAction":
    "platform-campaigns",
  "src/features/appointments/actions.ts:createPublicBookingRequestAction":
    "public-booking",
  "src/features/auth/password-recovery-actions.ts:requestPasswordRecovery":
    "password-recovery-request",
  "src/features/auth/password-recovery-actions.ts:resetRecoveredPassword":
    "password-recovery-reset",
  "src/features/auth/register-owner-action.ts:registerClinicOwner":
    "owner-registration",
  "src/features/auth/register-owner-action.ts:resendOwnerVerification":
    "owner-verification-resend",
  "src/features/auth/sign-in-action.ts:signIn": "authentication",
  "src/features/auth/sign-out-action.ts:signOut": "authentication",
  "src/features/onboarding/actions.ts:createClinic": "authenticated-bootstrap",
  "src/features/patients/actions.ts:requestPatientPortalMagicLink":
    "patient-portal",
  "src/features/patients/actions.ts:signOutPatientPortal": "patient-portal",
  "src/features/team/actions.ts:changeClinicMemberRole": "delegated-owner",
  "src/features/team/actions.ts:removeClinicMember": "delegated-owner",
} as const;

type ActionEntry = {
  name: string;
  body: string;
};

function getExportedActions(source: string): ActionEntry[] {
  const matches = Array.from(
    source.matchAll(
      new RegExp(
        "export\\s+(?:async\\s+)?function\\s+([A-Za-z0-9_]+)|" +
          "export\\s+const\\s+([A-Za-z0-9_]+)\\s*=",
        "g",
      ),
    ),
  );

  return matches.map((match, index) => {
    const name = match[1] ?? match[2];
    if (!name) throw new Error("Unable to parse an exported action name.");

    return {
      name,
      body: source.slice(
        match.index,
        matches[index + 1]?.index ?? source.length,
      ),
    };
  });
}

function actionKey(path: string, name: string): string {
  return `${path}:${name}`;
}

function findServerActionModules(directory: string): string[] {
  const entries = readdirSync(directory, { withFileTypes: true });
  const matches: string[] = [];

  for (const entry of entries) {
    const absolutePath = join(directory, entry.name);
    if (entry.isDirectory()) {
      matches.push(...findServerActionModules(absolutePath));
      continue;
    }

    const isTypeScriptFile =
      entry.name.endsWith(".ts") || entry.name.endsWith(".tsx");
    if (!entry.isFile() || !isTypeScriptFile) continue;

    const source = readFileSync(absolutePath, "utf8");
    if (source.startsWith('"use server"')) {
      matches.push(relative(process.cwd(), absolutePath).replaceAll("\\", "/"));
    }
  }

  return matches;
}
test("every Server Action module is present in the inventory", () => {
  const actualModules = findServerActionModules(
    join(process.cwd(), "src"),
  ).sort();
  assert.deepEqual(actualModules, Object.keys(actionInventory).sort());
});

test("all exported Server Actions match the reviewed inventory", () => {
  assert.equal(Object.keys(actionInventory).length, 42);

  let actionCount = 0;
  for (const [relativePath, expectedNames] of Object.entries(actionInventory)) {
    const source = readFileSync(join(process.cwd(), relativePath), "utf8");
    const actualNames = getExportedActions(source)
      .map((entry) => entry.name)
      .sort();

    assert.deepEqual(
      actualNames,
      [...expectedNames].sort(),
      "Export list changed; update the tenant-access catalog.",
    );
    actionCount += actualNames.length;
  }

  assert.equal(actionCount, 127);
});

test("each Server Action has a guard or explicit access exception", () => {
  const actualActionKeys = new Set<string>();
  for (const relativePath of Object.keys(actionInventory)) {
    const source = readFileSync(join(process.cwd(), relativePath), "utf8");
    const entries = getExportedActions(source);

    for (const entry of entries) {
      const key = actionKey(relativePath, entry.name);
      actualActionKeys.add(key);
      const classification =
        nonClinicAccess[
          actionKey(relativePath, entry.name) as keyof typeof nonClinicAccess
        ];

      if (
        classification === "operator-login" ||
        classification === "operator-factor" ||
        classification === "operator-logout"
      ) {
        assert.ok(entry.body.includes("createOperatorClient(true)"));
        if (classification === "operator-logout") {
          assert.ok(entry.body.includes("endSession(client)"));
        } else {
          assert.ok(entry.body.includes("readOperatorSession(client)"));
          if (classification === "operator-login") {
            assert.ok(entry.body.includes("platformAdminIds(process.env)"));
            assert.ok(entry.body.includes("signInWithPassword"));
          } else {
            assert.ok(entry.body.includes('session?.aal !== "aal1"'));
            assert.ok(
              entry.body.indexOf("readOperatorSession(client)") <
                entry.body.indexOf("auth.mfa."),
            );
          }
        }
        continue;
      }

      if (classification === "platform-support") {
        assert.ok(
          entry.body.includes(
            'requirePlatformAdmin("UPDATE_SUPPORT_TICKET", allowed)',
          ),
        );
        assert.ok(entry.body.includes("supportOperatorIds(process.env)"));
        assert.ok(
          entry.body.includes("DENTALFLOW_PLATFORM_SUPPORT_WRITES_ENABLED"),
        );
        assert.ok(
          entry.body.includes(
            "transitionSupportTicket(tx, actor.userId, parsed.data)",
          ) || entry.body.includes("supportTicketReply.create"),
        );
        continue;
      }

      if (classification === "platform-clinic-access") {
        assert.ok(
          entry.body.includes('requirePlatformAdmin("MANAGE_CLINIC_ACCESS",'),
        );
        assert.ok(entry.body.includes("clinicAccessOperatorIds(process.env)"));
        assert.ok(
          entry.body.includes(
            "transitionClinicAccess(transaction, actor.userId",
          ),
        );
        continue;
      }

      if (classification === "platform-feature-flags") {
        assert.ok(entry.body.includes("requirePlatformAdmin("));
        assert.ok(entry.body.includes('"MANAGE_FEATURE_FLAGS"'));
        assert.ok(
          entry.body.includes("clinicFeatureFlagOperatorIds(process.env)"),
        );
        assert.ok(
          entry.body.includes(
            "transitionClinicFeatureFlag(transaction, actor.userId",
          ),
        );
        continue;
      }

      if (classification === "platform-coupon-drafts") {
        assert.ok(entry.body.includes("requirePlatformAdmin("));
        assert.ok(entry.body.includes('"MANAGE_PLATFORM_CAMPAIGNS"'));
        assert.ok(entry.body.includes("couponDraftOperatorIds(process.env)"));
        assert.ok(entry.body.includes("prisma.$transaction("));
        assert.ok(
          entry.body.includes("createCouponDraft(") ||
            entry.body.includes("retireCouponDraft(") ||
            entry.body.includes("activateCouponDraft("),
        );
        continue;
      }

      if (classification === "platform-campaigns") {
        assert.ok(entry.body.includes("requirePlatformAdmin("));
        assert.ok(entry.body.includes('"MANAGE_PLATFORM_CAMPAIGNS"'));
        assert.ok(
          entry.body.includes("platformCampaignOperatorIds(process.env)"),
        );
        assert.ok(
          entry.body.includes("createPlatformCampaign(") ||
            entry.body.includes("cancelPlatformCampaign("),
        );
        continue;
      }

      if (classification === "public-booking") {
        assert.ok(entry.body.includes("getPublicBookingClinic"));
        assert.ok(entry.body.includes("createPublicAppointmentRequest"));
        continue;
      }

      if (classification === "owner-registration") {
        assert.ok(entry.body.includes("registrationCallback(process.env)"));
        assert.ok(entry.body.includes("auth.signUp"));
        assert.ok(entry.body.includes("auth.signOut"));
        continue;
      }

      if (classification === "owner-verification-resend") {
        assert.ok(entry.body.includes("registrationCallback(process.env)"));
        assert.ok(entry.body.includes("verificationEmailSchema.safeParse"));
        assert.ok(entry.body.includes("auth.resend"));
        assert.ok(entry.body.includes('type: "signup"'));
        continue;
      }

      if (classification === "password-recovery-request") {
        assert.ok(entry.body.includes("recoveryUrl(process.env)"));
        assert.ok(entry.body.includes("auth.resetPasswordForEmail"));
        continue;
      }

      if (classification === "password-recovery-reset") {
        assert.ok(entry.body.includes("recoveryUrl(process.env)"));
        assert.ok(entry.body.includes("resetPasswordSchema.safeParse"));
        assert.ok(entry.body.includes("completePasswordRecovery"));
        assert.ok(entry.body.includes('type: "recovery"'));
        assert.ok(entry.body.includes("auth.updateUser"));
        assert.ok(entry.body.includes("auth.signOut"));
        continue;
      }

      if (classification === "authentication") {
        assert.ok(
          entry.body.includes("signInWithPassword") ||
            entry.body.includes("auth.signOut"),
          actionKey(relativePath, entry.name),
        );
        continue;
      }

      if (classification === "authenticated-bootstrap") {
        assert.ok(
          entry.body.includes("getAuthenticatedUser"),
          actionKey(relativePath, entry.name),
        );
        continue;
      }

      if (classification === "patient-portal") {
        assert.ok(
          entry.body.includes("signInWithOtp") ||
            entry.body.includes("auth.signOut"),
          actionKey(relativePath, entry.name),
        );
        continue;
      }

      if (
        relativePath ===
          "src/features/appointments/patient-cancellation-actions.ts" &&
        entry.name === "requestPatientAppointmentCancellation"
      ) {
        assert.ok(entry.body.includes("supabase.auth.getUser"));
        assert.ok(entry.body.includes("email_confirmed_at"));
        assert.ok(entry.body.includes("createAuthorizedCancellation("));
        assert.ok(entry.body.includes("{ ...parsed.data, email, now:"));
        assert.ok(entry.body.includes("transaction.appointment.findFirst"));
        assert.ok(entry.body.includes("transaction.patientAppointment"));
        const isolationLevel = "TransactionIsolationLevel.Serializable";
        assert.ok(entry.body.includes(isolationLevel));
        const helper = readFileSync(
          join(
            process.cwd(),
            "src/features/appointments/lib/patient-cancellation.ts",
          ),
          "utf8",
        );
        assert.ok(helper.includes("normalizedEmail: input.email"));
        assert.ok(helper.includes("portalAccessEnabled: true"));
        assert.ok(helper.includes("portalAccessEnabledAt: { not: null }"));
        assert.ok(helper.includes("archivedAt: null"));
        assert.ok(helper.includes("id: input.appointmentId"));
        assert.ok(helper.includes("patientId: appointment.patientId"));
        continue;
      }

      if (classification === "delegated-owner") {
        assert.ok(entry.body.includes("mutateMembership"));
        assert.ok(source.includes("requireClinicRole"));
        continue;
      }

      assert.ok(
        entry.body.includes("requireClinicRole") ||
          entry.body.includes("requireClinicMembership"),
        key,
      );
    }
  }

  assert.equal(Object.keys(nonClinicAccess).length, 25);
  for (const exceptionKey of Object.keys(nonClinicAccess)) {
    assert.ok(
      actualActionKeys.has(exceptionKey),
      `Stale access exception: ${exceptionKey}`,
    );
  }
});

test("suspended clinics keep billing and support recovery paths only", () => {
  const gate = readFileSync(
    join(process.cwd(), "src/features/auth/lib/server-auth.ts"),
    "utf8",
  );
  assert.ok(gate.includes("!options.allowSuspended"));
  assert.ok(gate.includes("isClinicSuspended"));

  const recoveryRoutes = [
    "src/app/clinic/[clinicId]/suspended/page.tsx",
    "src/app/clinic/[clinicId]/billing/page.tsx",
    "src/app/clinic/[clinicId]/billing/history/page.tsx",
    "src/app/clinic/[clinicId]/billing/notifications/page.tsx",
    "src/app/clinic/[clinicId]/billing/history/[paymentId]/record/route.ts",
    "src/app/clinic/[clinicId]/support/page.tsx",
  ];
  const expectedExceptions = [
    ...recoveryRoutes.map((path) => [path, 1]),
    ["src/features/billing/actions.ts", 5],
    ["src/features/support/actions.ts", 2],
  ];
  const exceptions: Record<string, number> = {};
  for (const file of readdirSync("src", {
    recursive: true,
    encoding: "utf8",
  })) {
    if (!/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) continue;
    const path = `src/${file.replaceAll("\\", "/")}`;
    if (path === "src/features/auth/lib/server-auth.ts") continue;
    const source = readFileSync(path, "utf8");
    const uses = source.match(/\ballowSuspended\b/g) ?? [];
    if (uses.length === 0) continue;
    assert.equal(
      source.match(/\ballowSuspended\s*:\s*true\b/g)?.length,
      uses.length,
      `Suspension exceptions must be explicit in ${path}`,
    );
    exceptions[path] = uses.length;
  }
  assert.deepEqual(exceptions, Object.fromEntries(expectedExceptions));
});
