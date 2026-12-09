import assert from "node:assert/strict";
import test from "node:test";

import { authorizePlatformAdmin, platformAdminIds } from "./authorization";

const adminId = "10000000-0000-4000-8000-000000000001";
const otherId = "10000000-0000-4000-8000-000000000002";
const enabled = {
  DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
  DENTALFLOW_PLATFORM_ADMIN_USER_IDS: adminId,
};
const user = {
  id: adminId,
  email_confirmed_at: "2026-12-01T00:00:00Z",
  is_anonymous: false,
};
const claims = {
  sub: adminId,
  aal: "aal2",
  role: "authenticated",
  is_anonymous: false,
};

test("platform admin configuration fails closed", () => {
  assert.deepEqual(platformAdminIds({}), []);
  assert.deepEqual(platformAdminIds(enabled), [adminId]);
  assert.deepEqual(
    platformAdminIds({
      ...enabled,
      DENTALFLOW_PLATFORM_ADMIN_USER_IDS: adminId + ",invalid",
    }),
    [],
  );
  assert.deepEqual(
    platformAdminIds({
      ...enabled,
      DENTALFLOW_PLATFORM_ADMIN_ENABLED: "false",
    }),
    [],
  );
});

test("only an explicitly authorized verified MFA identity is admitted", () => {
  assert.deepEqual(authorizePlatformAdmin([adminId], user, claims), {
    userId: adminId,
    role: "PLATFORM_ADMIN",
  });
  assert.equal(authorizePlatformAdmin([], user, claims), null);
  assert.equal(authorizePlatformAdmin([adminId], null, claims), null);
  assert.equal(authorizePlatformAdmin([adminId], user, null), null);
  assert.equal(
    authorizePlatformAdmin(
      [adminId],
      { ...user, id: otherId },
      { ...claims, sub: otherId },
    ),
    null,
  );
});

test("MFA, verified email, matching subject and non-anonymous identity are mandatory", () => {
  for (const token of [
    { ...claims, aal: "aal1" },
    { ...claims, aal: undefined },
    { ...claims, sub: otherId },
    { ...claims, role: "service_role" },
    { ...claims, is_anonymous: true },
    { ...claims, is_anonymous: undefined },
  ]) {
    assert.equal(authorizePlatformAdmin([adminId], user, token), null);
  }
  for (const identity of [
    { ...user, email_confirmed_at: null },
    { ...user, is_anonymous: true },
    { ...user, is_anonymous: undefined },
  ]) {
    assert.equal(authorizePlatformAdmin([adminId], identity, claims), null);
  }
});
