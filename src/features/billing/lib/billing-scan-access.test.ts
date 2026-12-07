import assert from "node:assert/strict";
import test from "node:test";

import { billingScanAccess } from "./billing-scan-access";

const secret = "synthetic-cron-secret-for-unit-tests";
const auth = "Bearer " + secret;
const staging = {
  BILLING_NOTIFICATION_CRON_SECRET: secret,
  DENTALFLOW_BILLING_SCAN_ENABLED: "true",
  VERCEL_ENV: "preview",
  NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
  DATABASE_URL:
    "postgresql://postgres.zlloccntplmjtmqpntiy:fake@aws-0-test.pooler.supabase.com:6543/postgres",
  RAZORPAY_KEY_ID: "rzp_test_synthetic",
};

test("billing scan denies unauthenticated callers before checking configuration", () => {
  assert.equal(billingScanAccess(null, staging), 401);
  assert.equal(billingScanAccess("Bearer invalid", staging), 401);
  assert.equal(billingScanAccess(auth, {}), 401);
  assert.equal(
    billingScanAccess("Bearer short", {
      BILLING_NOTIFICATION_CRON_SECRET: "short",
    }),
    401,
  );
});

test("billing scan requires explicit staging-only enablement", () => {
  assert.equal(billingScanAccess(auth, staging), 200);
  for (const change of [
    { DENTALFLOW_BILLING_SCAN_ENABLED: undefined },
    { VERCEL_ENV: "production" },
    { RAZORPAY_KEY_ID: "rzp_live_synthetic" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" },
    { DATABASE_URL: "postgresql://localhost:5432/postgres" },
  ]) {
    assert.equal(billingScanAccess(auth, { ...staging, ...change }), 503);
  }
});
