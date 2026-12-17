import assert from "node:assert/strict";
import test from "node:test";

import {
  getPatientPagination,
  hasDuplicatePatientPhoneError,
  patientBelongsToClinic,
  patientInputSchema,
  patientSearchSchema,
  assertPatientWhatsAppConsent,
  PatientWhatsAppConsentRequiredError,
} from "@/features/patients/lib/patient-validation";
import {
  resolvePatientEnabledAtTimestamp,
  resolvePatientPortalAccess,
} from "@/features/patients/lib/patient-consent-timestamps";
import { normalizeIndianPhoneNumber } from "@/features/onboarding/lib/validation";

const clinicOne = "20000000-0000-4000-8000-000000000001";
const clinicTwo = "20000000-0000-4000-8000-000000000002";

test("validates and normalizes a patient's Indian phone number", () => {
  const patient = patientInputSchema.parse({
    fullName: "  Asha Patel ",
    phoneNumber: "09876-543210",
    whatsappOptIn: true,
    notes: "  Follow-up requested ",
  });

  assert.equal(patient.fullName, "Asha Patel");
  assert.equal(patient.phoneNumber, "+919876543210");
  assert.equal(patient.whatsappOptedInAt instanceof Date, true);
  assert.equal(patient.notes, "Follow-up requested");
});

test("rejects invalid Indian mobile numbers", () => {
  const result = patientInputSchema.safeParse({
    fullName: "Asha Patel",
    phoneNumber: "+911234567890",
    whatsappOptIn: false,
    notes: "",
  });

  assert.equal(result.success, false);
  assert.equal(normalizeIndianPhoneNumber("12345"), null);
});

test("clears the consent timestamp when WhatsApp opt-in is false", () => {
  const patient = patientInputSchema.parse({
    fullName: "Asha Patel",
    phoneNumber: "9876543210",
    whatsappOptIn: false,
    notes: "",
  });

  assert.equal(patient.whatsappOptedInAt, null);
});

test("requires an email address value before enabling portal access", () => {
  const patient = patientInputSchema.parse({
    fullName: "Asha Patel",
    phoneNumber: "9876543210",
    email: "  ASHA@example.com ",
    portalAccessEnabled: true,
    whatsappOptIn: false,
    notes: "",
  });
  assert.equal(patient.email, "asha@example.com");
  assert.equal(patient.portalAccessEnabled, true);
  assert.equal(patient.portalAccessEnabledAt instanceof Date, true);

  const invalid = patientInputSchema.safeParse({
    fullName: "Asha Patel",
    phoneNumber: "9876543210",
    email: "",
    portalAccessEnabled: true,
    whatsappOptIn: false,
    notes: "",
  });
  assert.equal(invalid.success, false);
});

test("preserves the original consent timestamp while consent remains enabled", () => {
  const recordedAt = new Date("2026-01-02T03:04:05.000Z");
  const laterEditAt = new Date("2026-02-03T04:05:06.000Z");

  assert.equal(
    resolvePatientEnabledAtTimestamp(true, true, recordedAt, laterEditAt),
    recordedAt,
  );
});

test("records a fresh timestamp when consent is newly enabled", () => {
  const newlyRecordedAt = new Date("2026-03-04T05:06:07.000Z");

  assert.equal(
    resolvePatientEnabledAtTimestamp(true, true, null, newlyRecordedAt),
    newlyRecordedAt,
  );
  assert.equal(
    resolvePatientEnabledAtTimestamp(true, false, null, newlyRecordedAt),
    newlyRecordedAt,
  );
});

test("clears the consent timestamp when consent is withdrawn", () => {
  assert.equal(
    resolvePatientEnabledAtTimestamp(false, true, new Date(), new Date()),
    null,
  );
});

test("maps only the clinic-scoped normalized phone unique conflict", () => {
  assert.equal(
    hasDuplicatePatientPhoneError({
      code: "P2002",
      meta: { target: ["clinicId", "normalizedPhone"] },
    }),
    true,
  );
  assert.equal(
    hasDuplicatePatientPhoneError({
      code: "P2002",
      meta: { target: ["clinicId", "fullName"] },
    }),
    false,
  );
  assert.equal(
    hasDuplicatePatientPhoneError(new Error("database error")),
    false,
  );
});

test("pagination clamps to valid pages and calculates offsets", () => {
  assert.deepEqual(getPatientPagination(25, 2), {
    page: 2,
    pageSize: 10,
    totalCount: 25,
    totalPages: 3,
    skip: 10,
    hasPreviousPage: true,
    hasNextPage: true,
  });
  assert.equal(getPatientPagination(25, 99).page, 3);
  assert.equal(getPatientPagination(0, 0).page, 1);
  assert.equal(getPatientPagination(0, 1).totalPages, 1);
});

test("does not treat a patient from another clinic as accessible", () => {
  assert.equal(
    patientBelongsToClinic({ clinicId: clinicOne }, clinicOne),
    true,
  );
  assert.equal(
    patientBelongsToClinic({ clinicId: clinicTwo }, clinicOne),
    false,
  );
  assert.equal(patientBelongsToClinic(null, clinicOne), false);
});

test("requires recorded consent before WhatsApp follow-up", () => {
  const recordedConsent = {
    whatsappOptIn: true,
    whatsappOptedInAt: new Date(),
  };

  assert.doesNotThrow(() => assertPatientWhatsAppConsent(recordedConsent));
  assert.throws(
    () =>
      assertPatientWhatsAppConsent({
        whatsappOptIn: false,
        whatsappOptedInAt: null,
      }),
    PatientWhatsAppConsentRequiredError,
  );
  assert.throws(
    () =>
      assertPatientWhatsAppConsent({
        whatsappOptIn: true,
        whatsappOptedInAt: null,
      }),
    PatientWhatsAppConsentRequiredError,
  );
});

test("email changes revoke patient portal access even when checked", () => {
  const recordedAt = new Date("2026-01-01T00:00:00Z");
  const existing = {
    normalizedEmail: "old@example.com",
    portalAccessEnabled: true,
    portalAccessEnabledAt: recordedAt,
  };
  const input = {
    email: "new@example.com",
    portalAccessEnabled: true,
    portalAccessEnabledAt: new Date(),
  };
  const disabled = {
    portalAccessEnabled: false,
    portalAccessEnabledAt: null,
  };
  assert.deepEqual(resolvePatientPortalAccess(existing, input), disabled);
  const removed = { ...input, email: null };
  assert.deepEqual(resolvePatientPortalAccess(existing, removed), disabled);
});

test("unchanged email preserves consent or allows fresh explicit approval", () => {
  const original = new Date("2026-01-01T00:00:00Z");
  const fresh = new Date("2026-02-01T00:00:00Z");
  const existing = {
    normalizedEmail: "patient@example.com",
    portalAccessEnabled: true,
    portalAccessEnabledAt: original,
  };
  const input = {
    email: existing.normalizedEmail,
    portalAccessEnabled: true,
    portalAccessEnabledAt: fresh,
  };
  const preserved = resolvePatientPortalAccess(existing, input);
  assert.equal(preserved.portalAccessEnabledAt, original);

  const disabled = {
    ...existing,
    portalAccessEnabled: false,
    portalAccessEnabledAt: null,
  };
  assert.equal(
    resolvePatientPortalAccess(disabled, input).portalAccessEnabledAt,
    fresh,
  );
  const revoked = { ...input, portalAccessEnabled: false };
  assert.equal(
    resolvePatientPortalAccess(existing, revoked).portalAccessEnabledAt,
    null,
  );
});

test("patient search rejects ambiguous and unsafe page input", () => {
  assert.equal(patientSearchSchema.parse({}).page, 1);
  assert.equal(patientSearchSchema.parse({ page: "2" }).page, 2);
  assert.equal(patientSearchSchema.parse({ page: 3 }).page, 3);
  for (const page of [
    true,
    null,
    ["2"],
    "2e3",
    "2.5",
    "0",
    "",
    "-1",
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.equal(patientSearchSchema.safeParse({ page }).success, false);
  }
});
