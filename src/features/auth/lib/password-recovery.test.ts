import assert from "node:assert/strict";
import test from "node:test";

import {
  completePasswordRecovery,
  recoveryUrl,
  resetPasswordSchema,
} from "./password-recovery";

test("recovery defaults off and requires a fixed HTTPS origin", () => {
  assert.equal(recoveryUrl({}), null);
  const env = { DENTALFLOW_PASSWORD_RECOVERY_ENABLED: "true" };
  assert.equal(
    recoveryUrl({ ...env, NEXT_PUBLIC_SITE_URL: "http://example.test" }),
    null,
  );
  assert.equal(
    recoveryUrl({ ...env, NEXT_PUBLIC_SITE_URL: "https://example.test/path" }),
    null,
  );
  assert.equal(
    recoveryUrl({ ...env, NEXT_PUBLIC_SITE_URL: "https://example.test" }),
    "https://example.test/reset-password",
  );
});

test("reset validates token and matching passwords before verification", () => {
  const valid = {
    token: "a".repeat(64),
    password: "synthetic-password",
    confirmation: "synthetic-password",
  };
  assert.ok(resetPasswordSchema.safeParse(valid).success);
  assert.equal(
    resetPasswordSchema.safeParse({ ...valid, token: "invalid" }).success,
    false,
  );
  assert.equal(
    resetPasswordSchema.safeParse({ ...valid, confirmation: "different" })
      .success,
    false,
  );
});

test("reset keeps the shared UTF-8 byte limit for new passwords", () => {
  const password = "क".repeat(24);
  const fields = { token: "a".repeat(64), password, confirmation: password };
  assert.ok(resetPasswordSchema.safeParse(fields).success);
  assert.equal(
    resetPasswordSchema.safeParse({
      ...fields,
      password: `${password}a`,
      confirmation: `${password}a`,
    }).success,
    false,
  );
});

test("a failed recovery verification cannot update a password", async () => {
  const result = await completePasswordRecovery(
    {
      verify: async () => false,
      update: async () => assert.fail("unexpected password update"),
      revoke: async () => assert.fail("unexpected session revocation"),
    },
    "synthetic-token",
    "synthetic-password",
  );
  assert.equal(result, "invalid");
});

test("verified recovery updates then revokes refresh sessions", async () => {
  const steps: string[] = [];
  const result = await completePasswordRecovery(
    {
      verify: async () => {
        steps.push("verify");
        return true;
      },
      update: async () => {
        steps.push("update");
        return true;
      },
      revoke: async () => {
        steps.push("revoke");
        return true;
      },
    },
    "synthetic-token",
    "synthetic-password",
  );
  assert.equal(result, "reset");
  assert.deepEqual(steps, ["verify", "update", "revoke"]);
});

test("revocation failure is not reported as full recovery success", async () => {
  const result = await completePasswordRecovery(
    {
      verify: async () => true,
      update: async () => true,
      revoke: async () => false,
    },
    "synthetic-token",
    "synthetic-password",
  );
  assert.equal(result, "reset-review");
});

test("verified recovery revokes sessions even when password update throws", async () => {
  let revoked = false;
  const result = await completePasswordRecovery(
    {
      verify: async () => true,
      update: async () => {
        throw new Error("private provider detail");
      },
      revoke: async () => {
        revoked = true;
        return true;
      },
    },
    "synthetic-token",
    "synthetic-password",
  );
  assert.equal(result, "invalid");
  assert.equal(revoked, true);
});

test("a thrown revocation is never reported as full recovery success", async () => {
  const result = await completePasswordRecovery(
    {
      verify: async () => true,
      update: async () => true,
      revoke: async () => {
        throw new Error("private provider detail");
      },
    },
    "synthetic-token",
    "synthetic-password",
  );
  assert.equal(result, "reset-review");
});
