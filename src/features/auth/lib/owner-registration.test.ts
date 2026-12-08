import assert from "node:assert/strict";
import test from "node:test";

import { registrationCallback, registrationSchema } from "./owner-registration";

test("owner registration is disabled unless explicitly configured", () => {
  assert.equal(registrationCallback({}), null);
  const enabled = { DENTALFLOW_OWNER_SIGNUP_ENABLED: "true" };
  for (const url of [
    "http://example.test",
    "https://user:pass@example.test",
    "https://example.test/path",
    "https://example.test/?next=elsewhere",
    "https://example.test/#fragment",
  ]) {
    assert.equal(
      registrationCallback({ ...enabled, NEXT_PUBLIC_SITE_URL: url }),
      null,
    );
  }
  assert.equal(
    registrationCallback({
      ...enabled,
      NEXT_PUBLIC_SITE_URL: "https://example.test",
    }),
    "https://example.test/auth/callback",
  );
});

test("owner registration requires valid email and matching long passwords", () => {
  const valid = {
    email: "owner@example.test",
    password: "synthetic-password",
    confirmation: "synthetic-password",
  };
  assert.ok(registrationSchema.safeParse(valid).success);
  assert.equal(
    registrationSchema.safeParse({ ...valid, confirmation: "different" })
      .success,
    false,
  );
  assert.equal(
    registrationSchema.safeParse({
      ...valid,
      password: "short",
      confirmation: "short",
    }).success,
    false,
  );
});
