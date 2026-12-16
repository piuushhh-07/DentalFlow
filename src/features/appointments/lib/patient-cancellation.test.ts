import assert from "node:assert/strict";
import test from "node:test";

import { createAuthorizedCancellation } from "./patient-cancellation";

const input = {
  email: "patient@example.com",
  appointmentId: "appointment-id",
  reason: "",
  now: new Date("2026-12-06T00:00:00Z"),
};

test("requires active portal access and eligible appointment in one lookup", async () => {
  let writes = 0;
  const result = await createAuthorizedCancellation(
    input,
    async (where) => {
      assert.deepEqual(where, {
        id: input.appointmentId,
        scheduledAt: { gt: input.now },
        status: { in: ["SCHEDULED", "CONFIRMED"] },
        patient: {
          normalizedEmail: input.email,
          portalAccessEnabled: true,
          portalAccessEnabledAt: { not: null },
          archivedAt: null,
        },
      });
      return null;
    },
    async () => false,
    async () => {
      writes += 1;
    },
  );

  assert.equal(result, false);
  assert.equal(writes, 0);
});

test("derives clinic and patient identity from the authorized appointment", async () => {
  const appointment = {
    id: input.appointmentId,
    clinicId: "clinic-id",
    patientId: "patient-id",
  };
  const result = await createAuthorizedCancellation(
    input,
    async () => appointment,
    async () => false,
    async (data) => {
      assert.deepEqual(data, {
        clinicId: appointment.clinicId,
        patientId: appointment.patientId,
        appointmentId: appointment.id,
        reason: null,
      });
    },
  );
  assert.equal(result, true);
});

test("does not report success when request creation fails", async () => {
  const appointment = {
    id: input.appointmentId,
    clinicId: "clinic-id",
    patientId: "patient-id",
  };
  await assert.rejects(
    createAuthorizedCancellation(
      input,
      async () => appointment,
      async () => false,
      async () => {
        throw new Error("Synthetic write failure");
      },
    ),
    /Synthetic write failure/,
  );
});

test("suspended clinics cannot create patient cancellation requests", async () => {
  let writes = 0;
  const result = await createAuthorizedCancellation(
    input,
    async () => ({
      id: input.appointmentId,
      clinicId: "clinic-id",
      patientId: "patient-id",
    }),
    async (clinicId) => clinicId === "clinic-id",
    async () => {
      writes += 1;
    },
  );
  assert.equal(result, false);
  assert.equal(writes, 0);
});
