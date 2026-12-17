import assert from "node:assert/strict";
import test from "node:test";

import { couponDraftOperatorIds } from "./coupon-draft-authorization";

const actor = "10000000-0000-4000-8000-000000000001";
const env = {
  VERCEL_ENV: "preview",
  NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
  DATABASE_URL:
    "postgresql://postgres.zlloccntplmjtmqpntiy:fixture@aws-0.pooler.supabase.com:6543/postgres",
  RAZORPAY_KEY_ID: "rzp_test_fixture",
  DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
  DENTALFLOW_PLATFORM_ADMIN_USER_IDS: actor,
  DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED: "true",
  DENTALFLOW_PLATFORM_CAMPAIGNS_USER_IDS: actor,
  DENTALFLOW_PLATFORM_COUPON_DRAFTS_ENABLED: "true",
  DENTALFLOW_PLATFORM_COUPON_DRAFTS_USER_IDS: actor,
};

test("coupon drafts require isolated staging and separate operator opt-in", () => {
  assert.deepEqual(couponDraftOperatorIds(env), [actor]);
  assert.deepEqual(couponDraftOperatorIds({}), []);
  for (const override of [
    { VERCEL_ENV: "production" },
    { RAZORPAY_KEY_ID: "rzp_live_fixture" },
    { DENTALFLOW_PLATFORM_COUPON_DRAFTS_ENABLED: "false" },
    { DENTALFLOW_PLATFORM_COUPON_DRAFTS_USER_IDS: actor + ",unknown" },
    { DENTALFLOW_PLATFORM_CAMPAIGNS_ENABLED: "false" },
  ]) {
    assert.deepEqual(couponDraftOperatorIds({ ...env, ...override }), []);
  }
});
