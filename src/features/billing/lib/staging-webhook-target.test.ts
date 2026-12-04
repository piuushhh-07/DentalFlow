import assert from "node:assert/strict";
import test from "node:test";
import { isStagingWebhookTarget } from "./staging-webhook-target";

const url =
  "postgresql://postgres.zlloccntplmjtmqpntiy@example-region.pooler.supabase.com:6543/postgres?pgbouncer=true";
test("receiver requires an isolated staging pool and a Razorpay test key", () => {
  assert.ok(isStagingWebhookTarget(url, "rzp_test_fixture"));
  for (const other of [
    undefined,
    "bad",
    url.replace("zlloccntplmjtmqpntiy", "other"),
    url.replace(".supabase.com", ".supabase.com.example"),
    url + "&host=localhost",
  ]) {
    assert.equal(isStagingWebhookTarget(other, "rzp_test_fixture"), false);
  }
  assert.equal(isStagingWebhookTarget(url, "rzp_live_fixture"), false);
  assert.equal(isStagingWebhookTarget(url), false);
});
