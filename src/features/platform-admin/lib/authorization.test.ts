import assert from "node:assert/strict";
import test from "node:test";

import {
  authorizePlatformAdmin,
  operatorDestination,
  operatorFactorState,
  platformAdminIds,
  verifiedOperatorIdentity,
} from "./authorization";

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

test("password verification is a preflight and cannot grant platform access", () => {
  const first = { ...claims, aal: "aal1" };
  assert.equal(verifiedOperatorIdentity([adminId], user, first)?.aal, "aal1");
  assert.equal(authorizePlatformAdmin([adminId], user, first), null);
  for (const bad of [
    { ...first, role: "anon" },
    { ...first, sub: otherId },
    { ...first, is_anonymous: true },
    { ...first, aal: "aal3" },
  ]) {
    assert.equal(verifiedOperatorIdentity([adminId], user, bad), null);
  }
});

test("operators must have a current dedicated grant and a permitted landing page", () => {
  const viewer = { userId: adminId, role: "VIEWER", revokedAt: null };
  const support = { ...viewer, role: "SUPPORT_AGENT" };
  assert.equal(
    operatorDestination(adminId, viewer, false, []),
    "/platform-admin",
  );
  assert.equal(
    operatorDestination(adminId, support, false, [adminId]),
    "/platform-admin/support",
  );
  assert.equal(operatorDestination(adminId, support, false, [otherId]), null);
  assert.equal(operatorDestination(adminId, viewer, true, []), null);
  for (const grant of [
    null,
    { ...viewer, revokedAt: new Date() },
    { ...viewer, userId: otherId },
    { ...viewer, role: "OWNER" },
  ]) {
    assert.equal(operatorDestination(adminId, grant, false, []), null);
  }
});

test("verified factors prevent a second enrollment or a weaker challenge", () => {
  const pending = { id: adminId, factor_type: "totp", status: "unverified" };
  const verified = { ...pending, id: otherId, status: "verified" };
  assert.deepEqual(operatorFactorState([]), { step: "enroll", ids: [] });
  assert.deepEqual(operatorFactorState([pending]), {
    step: "enroll",
    ids: [adminId],
  });
  assert.deepEqual(operatorFactorState([pending, verified]), {
    step: "challenge",
    ids: [otherId],
  });
  assert.equal(
    operatorFactorState([{ ...verified, factor_type: "phone" }]),
    null,
  );
  assert.equal(operatorFactorState([{ ...verified, id: "invalid" }]), null);
  assert.equal(
    operatorFactorState([{ ...pending, status: "unexpected" }]),
    null,
  );
});

test("malformed email confirmation cannot authorize a platform operator", () => {
  assert.equal(
    authorizePlatformAdmin(
      [adminId],
      { ...user, email_confirmed_at: "invalid" },
      claims,
    ),
    null,
  );
});

test("future confirmations and duplicate MFA factors are rejected", () => {
  assert.equal(
    authorizePlatformAdmin(
      [adminId],
      { ...user, email_confirmed_at: "2999-01-01T00:00:00Z" },
      claims,
    ),
    null,
  );
  const factor = { id: adminId, factor_type: "totp", status: "verified" };
  assert.equal(operatorFactorState([factor, factor]), null);
  assert.equal(
    operatorFactorState([factor, { ...factor, status: "unverified" }]),
    null,
  );
});
