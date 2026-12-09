import assert from "node:assert/strict";
import test from "node:test";

import {
  clinicDirectoryFilters,
  clinicDirectoryHref,
} from "./clinic-directory";

test("clinic directory restricts filters and bounds pages", () => {
  assert.deepEqual(
    clinicDirectoryFilters({ q: "  Demo ", status: "ACTIVE", page: "2" }),
    { q: "Demo", status: "ACTIVE", page: 2 },
  );
  assert.deepEqual(
    clinicDirectoryFilters({ q: ["a", "b"], status: "UNKNOWN", page: "-1" }),
    { q: "", status: "", page: 1 },
  );
  assert.equal(clinicDirectoryFilters({ q: "x".repeat(81) }).q, "");
  assert.equal(clinicDirectoryFilters({ page: "9999" }).page, 1000);
  assert.equal(clinicDirectoryFilters({ page: "1e3" }).page, 1);
  assert.equal(
    clinicDirectoryHref(
      clinicDirectoryFilters({ q: "A&B", status: "TRIALING" }),
      2,
    ),
    "/platform-admin/clinics?q=A%26B&status=TRIALING&page=2",
  );
});
