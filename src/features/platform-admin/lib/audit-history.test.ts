import assert from "node:assert/strict";
import test from "node:test";

import { auditHistoryFilter, auditOperatorIds } from "./audit-history";

test("audit history is disabled unless explicitly enabled", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  const env = {
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
    DENTALFLOW_PLATFORM_AUDIT_USER_IDS: id,
  };
  assert.deepEqual(auditOperatorIds(env), []);
  const enabled = { ...env, DENTALFLOW_PLATFORM_AUDIT_ENABLED: "true" };
  assert.deepEqual(auditOperatorIds(enabled), [id]);
  assert.deepEqual(
    auditOperatorIds({ ...enabled, DENTALFLOW_PLATFORM_AUDIT_USER_IDS: "x" }),
    [],
  );
});

test("audit history filters accept only fixed outcomes", () => {
  assert.equal(auditHistoryFilter("DENIED"), "DENIED");
  assert.equal(auditHistoryFilter("AUTHORIZED"), "AUTHORIZED");
  assert.equal(auditHistoryFilter(["DENIED"]), "ALL");
  assert.equal(auditHistoryFilter(undefined), "ALL");
});
