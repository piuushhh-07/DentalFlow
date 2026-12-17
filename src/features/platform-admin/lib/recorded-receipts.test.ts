import assert from "node:assert/strict";
import test from "node:test";

import {
  formatRecordedRupees,
  receiptOperatorIds,
  receiptWindow,
} from "./recorded-receipts";

test("receipt access requires a separate valid allowlist and both flags", () => {
  const id = "f1b2c3d4-e5f6-4789-a123-123456789abc";
  const env = {
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
    DENTALFLOW_PLATFORM_RECEIPTS_ENABLED: "true",
    DENTALFLOW_PLATFORM_RECEIPTS_USER_IDS: id,
  };
  assert.deepEqual(receiptOperatorIds(env), [id]);
  assert.deepEqual(
    receiptOperatorIds({ ...env, DENTALFLOW_PLATFORM_ADMIN_ENABLED: "false" }),
    [],
  );
  assert.deepEqual(
    receiptOperatorIds({
      ...env,
      DENTALFLOW_PLATFORM_RECEIPTS_ENABLED: "false",
    }),
    [],
  );
  assert.deepEqual(
    receiptOperatorIds({
      ...env,
      DENTALFLOW_PLATFORM_RECEIPTS_USER_IDS: id + ",bad",
    }),
    [],
  );
});

test("receipt window is exactly 30 days with an exclusive end", () => {
  const end = new Date("2026-12-09T12:00:00Z");
  const window = receiptWindow(end);
  assert.equal(window.start.toISOString(), "2026-11-09T12:00:00.000Z");
  assert.equal(window.end, end);
  assert.throws(() => receiptWindow(new Date("invalid")));
});

test("recorded payment formatting preserves exact minor units", () => {
  assert.equal(formatRecordedRupees(BigInt(0)), "₹0.00");
  assert.equal(formatRecordedRupees(BigInt(123456789)), "₹12,34,567.89");
  assert.throws(() => formatRecordedRupees(BigInt(-1)));
});

test("receipt windows reject a start date outside the Date range", () => {
  assert.throws(
    () => receiptWindow(new Date(-8640000000000000)),
    /Invalid report date/,
  );
});
