import assert from "node:assert/strict";
import test from "node:test";

import { checkStagingReceiverAndExpiredCheckouts } from "./staging-receiver-evidence";

const env = {
  VERCEL_ENV: "preview",
  NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
  DATABASE_URL:
    "postgresql://postgres.zlloccntplmjtmqpntiy:synthetic@aws-0-test.pooler.supabase.com:6543/postgres",
  RAZORPAY_KEY_ID: "rzp_test_synthetic",
  DENTALFLOW_AUTOPAY_TRIALS_ENABLED: "true",
};
const rejectUnsigned = async () =>
  Response.json({ error: "Invalid webhook signature." }, { status: 400 });

test("receiver evidence refuses other targets without any requests", async () => {
  const unexpected = async () => {
    throw new Error("Unexpected request");
  };
  for (const override of [
    { VERCEL_ENV: "production" },
    { RAZORPAY_KEY_ID: "rzp_live_synthetic" },
    { DENTALFLOW_AUTOPAY_TRIALS_ENABLED: "false" },
  ]) {
    assert.equal(
      await checkStagingReceiverAndExpiredCheckouts(
        { ...env, ...override },
        unexpected,
        unexpected,
        unexpected,
      ),
      null,
    );
  }
});

test("reports aggregate expired checkout evidence without identifiers", async () => {
  const statuses = ["expired", "authenticated", "active", "cancelled"];
  const result = await checkStagingReceiverAndExpiredCheckouts(
    env,
    async () =>
      statuses.map((_, i) => ({
        providerSubscriptionId: "sub_synthetic" + i,
        planVersion: { providerPlanId: "plan_synthetic" },
      })),
    async (id) => {
      const index = Number(id.at(-1));
      return {
        id,
        plan_id: index === 3 ? "plan_wrong" : "plan_synthetic",
        status: statuses[index],
        paid_count: index === 2 ? 1 : 0,
        secret: "private response",
      };
    },
    rejectUnsigned,
  );
  assert.equal(result?.receiver, true);
  assert.deepEqual(result?.expired, {
    checked: 4,
    more: false,
    terminal: 1,
    review: 1,
    paid: 1,
    unverified: 1,
  });
  assert.doesNotMatch(JSON.stringify(result), /synthetic|private response/);
});

test("limits lookups and reports independent failures", async () => {
  let calls = 0;
  const result = await checkStagingReceiverAndExpiredCheckouts(
    env,
    async () =>
      Array.from({ length: 11 }, (_, i) => ({
        providerSubscriptionId: "sub_synthetic" + i,
        planVersion: { providerPlanId: "plan_synthetic" },
      })),
    async () => {
      calls += 1;
      throw new Error("private network details");
    },
    async () => Response.json({}, { status: 503 }),
  );
  assert.equal(calls, 10);
  assert.equal(result?.receiver, false);
  assert.equal(result?.expired?.more, true);
  assert.equal(result?.expired?.unverified, 10);
  const unavailable = await checkStagingReceiverAndExpiredCheckouts(
    env,
    async () => {
      throw new Error("private database details");
    },
    async () => null,
    rejectUnsigned,
  );
  assert.equal(unavailable?.receiver, true);
  assert.equal(unavailable?.expired, null);
});
