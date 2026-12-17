import assert from "node:assert/strict";
import test from "node:test";

import { overviewNavigation } from "./overview-navigation";

const actor = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const env = {
  DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
  DENTALFLOW_PLATFORM_ADMIN_USER_IDS: actor + "," + other,
  DENTALFLOW_PLATFORM_CLINIC_DIRECTORY_ENABLED: "true",
  DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED: "true",
  DENTALFLOW_PLATFORM_CAMPAIGNS_USER_IDS: actor,
  DENTALFLOW_PLATFORM_RECEIPTS_ENABLED: "true",
  DENTALFLOW_PLATFORM_RECEIPTS_USER_IDS: actor,
  DENTALFLOW_PLATFORM_AUDIT_ENABLED: "true",
  DENTALFLOW_PLATFORM_AUDIT_USER_IDS: other,
};

test("overview shortcuts follow route flags and operator allowlists", () => {
  assert.deepEqual(
    overviewNavigation(env, actor).map((item) => item.href),
    [
      "/platform-admin/clinics",
      "/platform-admin/campaigns",
      "/platform-admin/receipts",
    ],
  );
  assert.deepEqual(
    overviewNavigation(env, other).map((item) => item.href),
    ["/platform-admin/clinics", "/platform-admin/audit"],
  );
  assert.deepEqual(overviewNavigation(env, "unknown"), []);
  assert.deepEqual(overviewNavigation({}, actor), []);
  assert.deepEqual(
    overviewNavigation(
      { ...env, DENTALFLOW_PLATFORM_ADMIN_ENABLED: "false" },
      actor,
    ),
    [],
  );
});
