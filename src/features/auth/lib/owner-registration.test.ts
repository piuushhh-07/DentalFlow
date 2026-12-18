import assert from "node:assert/strict";
import test from "node:test";

import {
  registrationCallback,
  registrationSchema,
  verificationEmailSchema,
  verificationResendOutcome,
} from "./owner-registration";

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

test("owner registration only accepts passwords within the UTF-8 byte limit", () => {
  for (const password of ["a".repeat(72), "क".repeat(24)]) {
    const fields = {
      email: "owner@example.test",
      password,
      confirmation: password,
    };
    assert.ok(registrationSchema.safeParse(fields).success);
    assert.equal(
      registrationSchema.safeParse({
        ...fields,
        password: `${password}a`,
        confirmation: `${password}a`,
      }).success,
      false,
    );
  }
});

test("verification resend validates and normalizes the email", () => {
  assert.equal(
    verificationEmailSchema.parse(" Owner@Example.test "),
    "owner@example.test",
  );
  assert.equal(verificationEmailSchema.safeParse("invalid").success, false);
});

test("verification resend masks account existence and preserves rate limits", () => {
  for (const error of [
    null,
    { status: 400, code: "user_not_found" },
    { status: 422, code: "email_already_confirmed" },
  ]) {
    assert.equal(verificationResendOutcome(error), "resend-submitted");
  }
  for (const error of [
    { status: 429 },
    { code: "over_email_send_rate_limit" },
    { code: "over_request_rate_limit" },
  ]) {
    assert.equal(verificationResendOutcome(error), "resend-rate-limited");
  }
});

test("unapproved legal policies keep production registration closed", () => {
  const config = {
    DENTALFLOW_OWNER_SIGNUP_ENABLED: "true",
    NEXT_PUBLIC_SITE_URL: "https://example.test",
  };
  assert.equal(
    registrationCallback({ ...config, VERCEL_ENV: "production" }),
    null,
  );
  assert.equal(
    registrationCallback({ ...config, VERCEL_ENV: "preview" }),
    "https://example.test/auth/callback",
  );
});
