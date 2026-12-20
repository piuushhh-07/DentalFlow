import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";

import {
  readRecurringEstimates,
  summarizeRecurringEstimates,
} from "./recurring-estimates";

test("recurring estimates normalize annual and monthly amounts exactly", () => {
  const result = summarizeRecurringEstimates([
    {
      scheduled: false,
      code: "STARTER_MONTHLY",
      count: BigInt(1),
      annualMinor: BigInt(598800),
    },
    {
      scheduled: false,
      code: "STARTER_ANNUAL",
      count: BigInt(1),
      annualMinor: BigInt(499900),
    },
  ]);
  assert.equal(result.annualMinor, BigInt(1098700));
  assert.equal(result.monthlyMinor, BigInt(91558));
  assert.equal(result.plans.length, 6);
  assert.equal(result.plans[0]?.count, BigInt(1));
  assert.equal(summarizeRecurringEstimates([]).monthlyMinor, BigInt(0));
});

test("recurring estimates reject unknown or duplicate plan buckets", () => {
  const row = {
    scheduled: false,
    code: "STARTER_MONTHLY",
    count: BigInt(1),
    annualMinor: BigInt(598800),
  };
  assert.throws(() => summarizeRecurringEstimates([row, row]));
  assert.throws(() =>
    summarizeRecurringEstimates([{ ...row, code: "UNKNOWN" }]),
  );
  assert.throws(() =>
    summarizeRecurringEstimates([{ ...row, count: BigInt(-1) }]),
  );
});

test("scheduled cancellations stay outside all six recurring plan totals", () => {
  const prices = [
    ["STARTER_MONTHLY", 49900 * 12],
    ["STARTER_ANNUAL", 499900],
    ["PROFESSIONAL_MONTHLY", 99900 * 12],
    ["PROFESSIONAL_ANNUAL", 999900],
    ["CLINIC_PLUS_MONTHLY", 149900 * 12],
    ["CLINIC_PLUS_ANNUAL", 1499900],
  ] as const;
  const rows = prices.map(([code, price]) => ({
    code,
    annualMinor: BigInt(price),
    count: BigInt(1),
    scheduled: false,
  }));
  const result = summarizeRecurringEstimates([
    ...rows,
    { ...rows[0], scheduled: true },
  ]);
  assert.equal(result.count, BigInt(6));
  assert.equal(result.annualMinor, BigInt(6596100));
  assert.equal(result.monthlyMinor, BigInt(549675));
  assert.equal(result.scheduledCount, BigInt(1));
  assert.equal(result.scheduledAnnualMinor, BigInt(598800));
  assert.throws(() =>
    summarizeRecurringEstimates([{ ...rows[0], annualMinor: BigInt(598801) }]),
  );
  assert.throws(() =>
    summarizeRecurringEstimates([{ ...rows[0], count: BigInt(0) }]),
  );
});

test("discounted estimates require scoped immutable one-cycle evidence and reject prior payments", async () => {
  let sql = "";
  const db = {
    $queryRaw: async (strings: TemplateStringsArray, ..._values: unknown[]) => {
      sql = strings.join("?");
      return [];
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  await readRecurringEstimates(db);
  assert.match(sql, /redemption\."clinicId" = clinic.id/);
  assert.match(sql, /redemption\."subscriptionId" = current_subscription.id/);
  assert.match(sql, /redemption.status = 'REDEEMED'/);
  assert.match(sql, /redemption\."discountDurationCycles" = 1/);
  assert.match(sql, /redemption\."planCode" = plan.code/);
  assert.match(sql, /coupon.version = redemption\."couponVersion"/);
  assert.match(sql, /coupon.percent = redemption.percent/);
  assert.match(sql, /earlier\."paidAt" IS NULL/);
  assert.match(sql, /redemption\."expectedMinor" = payment\."amountMinor"/);
  assert.match(sql, /earlier\."paidAt" <= payment\."paidAt"/);
  assert.match(sql, /competing.status = 'REDEEMED'/);
});
