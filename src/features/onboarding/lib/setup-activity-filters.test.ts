import assert from "node:assert/strict";
import test from "node:test";

import { setupActivityFilters } from "./setup-activity-filters";

test("optional setup progress uses active tenant patients and valid visits", () => {
  const clinicId = "clinic-fixture";
  assert.deepEqual(setupActivityFilters(clinicId), {
    patient: { clinicId, archivedAt: null },
    appointment: {
      clinicId,
      patient: { clinicId, archivedAt: null },
      status: { notIn: ["CANCELLED", "NO_SHOW"] },
    },
  });
});

test("setup activity filters never reuse another clinic's scope", () => {
  const first = setupActivityFilters("clinic-first");
  const second = setupActivityFilters("clinic-second");
  assert.equal(first.patient.clinicId, "clinic-first");
  assert.equal(first.appointment.patient.clinicId, "clinic-first");
  assert.equal(second.patient.clinicId, "clinic-second");
  assert.equal(second.appointment.clinicId, "clinic-second");
  assert.equal(second.appointment.patient.clinicId, "clinic-second");
});
