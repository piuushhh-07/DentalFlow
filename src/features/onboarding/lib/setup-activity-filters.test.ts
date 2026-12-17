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
