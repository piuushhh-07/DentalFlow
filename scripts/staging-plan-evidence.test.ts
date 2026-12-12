import assert from "node:assert/strict";
import test from "node:test";

import { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";
import {
  verifyProviderCommercialPlan,
  verifyStoredCommercialPlan,
} from "./staging-plan-evidence";

test("all six commercial plans require matching stored and provider terms", () => {
  for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
    const version = {
      ...plan,
      currency: "INR",
      trialDays: 0,
      graceDays: 7,
      providerPlanId: "plan_fixture",
    };
    const id = verifyStoredCommercialPlan(plan, version);
    const remote = {
      id,
      period: plan.interval === "MONTH" ? "monthly" : "yearly",
      interval: plan.intervalCount,
      item: { currency: "INR", amount: plan.amountMinor },
    };
    verifyProviderCommercialPlan(plan, id, remote);
    for (const change of [
      { code: "OTHER" },
      { currency: "USD" },
      { amountMinor: 1 },
      { interval: "DAY" },
      { intervalCount: 2 },
      { totalBillingCycles: 1 },
      { trialDays: 7 },
      { graceDays: 0 },
      { entitlements: {} },
      { providerPlanId: null },
      { providerPlanId: "../other" },
    ]) {
      assert.throws(() =>
        verifyStoredCommercialPlan(plan, { ...version, ...change }),
      );
    }
    for (const payload of [
      null,
      { ...remote, id: "plan_other" },
      { ...remote, period: "daily" },
      { ...remote, interval: 2 },
      { ...remote, item: { ...remote.item, currency: "USD" } },
      { ...remote, item: { ...remote.item, amount: 1 } },
    ]) {
      assert.throws(() => verifyProviderCommercialPlan(plan, id, payload));
    }
  }
});

test("hosted plan checks require the AutoPay preview and expose only display values", async () => {
  const { checkStagingCatalogue } =
    await import("../src/features/billing/lib/staging-plan-evidence");
  const env = {
    VERCEL_ENV: "preview",
    DENTALFLOW_AUTOPAY_TRIALS_ENABLED: "true",
    NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
    DATABASE_URL:
      "postgresql://postgres.zlloccntplmjtmqpntiy@fixture.pooler.supabase.com:6543/postgres",
    RAZORPAY_KEY_ID: "rzp_test_fixture",
  };
  const plans = DENTALFLOW_COMMERCIAL_PLANS.map((plan, index) => ({
    ...plan,
    currency: "INR",
    trialDays: 0,
    graceDays: 7,
    providerPlanId: "plan_private" + index,
  }));
  let reads = 0;
  const load = async () => {
    reads++;
    return plans;
  };
  const ids: string[] = [];
  const get = async (id: string) => {
    ids.push(id);
    const plan = plans.find((row) => row.providerPlanId === id)!;
    return {
      id,
      period: plan.interval === "MONTH" ? "monthly" : "yearly",
      interval: 1,
      item: { currency: "INR", amount: plan.amountMinor },
      notes: "private",
    };
  };
  for (const override of [
    { VERCEL_ENV: "production" },
    { RAZORPAY_KEY_ID: "rzp_live_fixture" },
    { DATABASE_URL: "postgresql://localhost/other" },
    { DENTALFLOW_AUTOPAY_TRIALS_ENABLED: "false" },
  ]) {
    assert.equal(
      await checkStagingCatalogue({ ...env, ...override }, load, get),
      null,
    );
  }
  assert.equal(reads, 0);
  assert.deepEqual(ids, []);
  const result = await checkStagingCatalogue(env, load, get);
  assert.equal(result?.verified, 6);
  assert.deepEqual(
    ids,
    plans.map((plan) => plan.providerPlanId),
  );
  assert.doesNotMatch(JSON.stringify(result), /private|rzp_|postgresql/);
  const missing = await checkStagingCatalogue(
    env,
    async () => {
      throw new Error("private");
    },
    get,
  );
  assert.equal(missing, null);
  ids.length = 0;
  const mixed = await checkStagingCatalogue(
    env,
    async () => [
      { ...plans[1], providerPlanId: "../invalid" },
      ...plans.slice(2),
    ],
    async (id) => {
      if (id === plans[2].providerPlanId) throw new Error("private");
      const response = await get(id);
      return id === plans[3].providerPlanId
        ? { ...response, period: "daily" }
        : response;
    },
  );
  assert.deepEqual(
    mixed?.rows.map((r) => r.status),
    [
      "Missing plan",
      "Check local terms",
      "Lookup unavailable",
      "Check Razorpay terms",
      "Verified",
      "Verified",
    ],
  );
  assert.equal(mixed?.verified, 2);
  assert.doesNotMatch(JSON.stringify(mixed), /private|invalid/);
  assert.deepEqual(
    ids,
    plans.slice(3).map((p) => p.providerPlanId),
  );
});
