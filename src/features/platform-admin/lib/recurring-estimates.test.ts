import assert from "node:assert/strict";
import test from "node:test";

import { summarizeRecurringEstimates } from "./recurring-estimates";

test("recurring estimates normalize annual and monthly amounts exactly", () => {
  const result = summarizeRecurringEstimates([
    { code: "STARTER_MONTHLY", count: BigInt(1), annualMinor: BigInt(598800) },
    { code: "STARTER_ANNUAL", count: BigInt(1), annualMinor: BigInt(499900) },
  ]);
  assert.equal(result.annualMinor, BigInt(1098700));
  assert.equal(result.monthlyMinor, BigInt(91558));
  assert.equal(result.plans.length, 6);
  assert.equal(result.plans[0]?.count, BigInt(1));
  assert.equal(summarizeRecurringEstimates([]).monthlyMinor, BigInt(0));
});

test("recurring estimates reject unknown or duplicate plan buckets", () => {
  const row = {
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
