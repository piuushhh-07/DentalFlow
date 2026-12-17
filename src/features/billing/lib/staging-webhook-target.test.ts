import assert from "node:assert/strict";
import test from "node:test";
import {
  isStagingBillingTarget,
  isStagingWebhookTarget,
} from "./staging-webhook-target";

const url =
  "postgresql://postgres.zlloccntplmjtmqpntiy@example-region.pooler.supabase.com:6543/postgres?pgbouncer=true";
test("receiver requires an isolated staging pool and a Razorpay test key", () => {
  assert.ok(isStagingWebhookTarget(url, "rzp_test_fixture"));
  assert.ok(isStagingWebhookTarget(url + "&schema=public", "rzp_test_fixture"));
  for (const other of [
    undefined,
    "bad",
    url.replace("zlloccntplmjtmqpntiy", "other"),
    url.replace(".supabase.com", ".supabase.com.example"),
    url + "&host=localhost",
    url + "&dbname=other",
    url + "&HOST=localhost",
    url + "&pgbouncer=false",
    url + "&schema=private",
    url + "#fragment",
    url.replace("/postgres?", "/other?"),
  ]) {
    assert.equal(isStagingWebhookTarget(other, "rzp_test_fixture"), false);
  }
  assert.equal(isStagingWebhookTarget(url, "rzp_live_fixture"), false);
  assert.equal(isStagingWebhookTarget(url), false);
});

test("billing preview requires matching auth, database and payment targets", () => {
  const env = {
    VERCEL_ENV: "preview",
    NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
    DATABASE_URL: url,
    RAZORPAY_KEY_ID: "rzp_test_fixture",
  };
  assert.equal(isStagingBillingTarget(env), true);
  for (const override of [
    { VERCEL_ENV: "production" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" },
    { DATABASE_URL: undefined },
    { DATABASE_URL: url.replace("zlloccntplmjtmqpntiy", "other") },
    { RAZORPAY_KEY_ID: "rzp_live_fixture" },
  ]) {
    assert.equal(isStagingBillingTarget({ ...env, ...override }), false);
  }
});
