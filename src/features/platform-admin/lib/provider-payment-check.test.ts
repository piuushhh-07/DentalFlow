import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";

import {
  compareProviderPayment,
  providerCheckEnabled,
  readProviderPaymentCheck,
} from "./provider-payment-check";

const row = {
  providerPaymentId: "pay_fixture",
  providerInvoiceId: "inv_fixture",
  amountMinor: 49900,
  currency: "INR",
};
const provider = {
  id: row.providerPaymentId,
  entity: "payment",
  amount: row.amountMinor,
  currency: row.currency,
  invoice_id: row.providerInvoiceId,
  status: "captured",
  captured: true,
  amount_refunded: 0,
};

test("provider verification requires matching capture and invoice fields", () => {
  assert.equal(compareProviderPayment(row, provider), "matched");
  for (const changed of [
    { id: "pay_other" },
    { amount: 1 },
    { currency: "USD" },
    { invoice_id: null },
    { captured: false },
    { status: "authorized" },
    { amount_refunded: 1 },
  ]) {
    assert.equal(
      compareProviderPayment(row, { ...provider, ...changed }),
      "discrepancy",
    );
  }
  assert.equal(compareProviderPayment(row, {}), "unavailable");
});

test("provider checks default off and never allow production or live keys", () => {
  const env = {
    DENTALFLOW_PLATFORM_PROVIDER_CHECK_ENABLED: "true",
    VERCEL_ENV: "preview",
    NEXT_PUBLIC_SUPABASE_URL: "https://zlloccntplmjtmqpntiy.supabase.co",
    DATABASE_URL:
      "postgresql://postgres.zlloccntplmjtmqpntiy:fixture@aws-0.pooler.supabase.com:6543/postgres",
    RAZORPAY_KEY_ID: "rzp_test_fixture",
  };
  assert.equal(providerCheckEnabled(env), true);
  assert.equal(providerCheckEnabled({}), false);
  assert.equal(
    providerCheckEnabled({ ...env, VERCEL_ENV: "production" }),
    false,
  );
  assert.equal(
    providerCheckEnabled({ ...env, RAZORPAY_KEY_ID: "rzp_live_fixture" }),
    false,
  );
  assert.equal(
    providerCheckEnabled({ ...env, DATABASE_URL: "postgresql://localhost/db" }),
    false,
  );
});

test("provider sample bounds reads and exposes only aggregate outcomes", async () => {
  const rows = Array.from({ length: 6 }, (_, index) => ({
    ...row,
    providerPaymentId: "pay_fixture" + index,
  }));
  const db = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      assert.match(strings.join(" "), /LIMIT/);
      assert.equal(values[values.length - 1], 6);
      return rows;
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  const calls: string[] = [];
  const result = await readProviderPaymentCheck(db, async (id) => {
    calls.push(id);
    if (id.endsWith("1")) throw new Error("private provider error");
    return {
      ...provider,
      id,
      amount: id.endsWith("2") ? 1 : provider.amount,
      email: "private@example.com",
    };
  });
  assert.equal(calls.length, 5);
  assert.deepEqual(result, {
    sampled: 5,
    matched: 3,
    discrepancies: 1,
    unavailable: 1,
    truncated: true,
  });
});

test("duplicate local payment IDs cannot count as independent matches", async () => {
  const db = {
    $queryRaw: async () => [row, row],
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  let calls = 0;
  const result = await readProviderPaymentCheck(db, async () => {
    calls++;
    return provider;
  });
  assert.equal(calls, 1);
  assert.equal(result.matched, 1);
  assert.equal(result.discrepancies, 1);
});
