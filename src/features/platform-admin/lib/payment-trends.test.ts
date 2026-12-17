import assert from "node:assert/strict";
import test from "node:test";

import {
  paymentTrendWindow,
  readPaymentTrends,
  summarizePaymentTrends,
} from "./payment-trends";

const asOf = new Date("2026-12-17T06:00:00Z");

test("trend windows contain sixty complete IST calendar days", () => {
  const window = paymentTrendWindow(asOf);
  assert.equal(window.end.toISOString(), "2026-12-16T18:30:00.000Z");
  assert.equal(
    window.currentStart.toISOString(),
    "2026-11-16T18:30:00.000Z",
  );
  assert.equal(window.start.toISOString(), "2026-10-17T18:30:00.000Z");
  assert.throws(() => paymentTrendWindow(new Date("invalid")));
});

test("trend totals are exact and missing days are zero-filled", () => {
  const rows = [
    { day: "2026-10-18", count: BigInt(1), amountMinor: BigInt(49900) },
    { day: "2026-11-17", count: BigInt(2), amountMinor: BigInt(99800) },
    { day: "2026-12-16", count: BigInt(1), amountMinor: BigInt(99900) },
  ];
  const report = summarizePaymentTrends(rows, asOf);
  assert.equal(report.daily.length, 30);
  assert.equal(report.daily[0].day, "2026-11-17");
  assert.equal(report.daily[1].amountMinor, BigInt(0));
  assert.deepEqual(report.current, {
    count: BigInt(3),
    amountMinor: BigInt(199700),
  });
  assert.deepEqual(report.previous, {
    count: BigInt(1),
    amountMinor: BigInt(49900),
  });
  assert.equal(
    summarizePaymentTrends([], asOf).current.amountMinor,
    BigInt(0),
  );
  assert.throws(() => summarizePaymentTrends([...rows, rows[0]], asOf));
  assert.throws(() =>
    summarizePaymentTrends([{ ...rows[0], day: "2026-12-17" }], asOf),
  );
  assert.throws(() =>
    summarizePaymentTrends([{ ...rows[0], amountMinor: BigInt(-1) }], asOf),
  );
});

test("trend query uses a bounded parameterized window and gross INR filters", async () => {
  let calls = 0;
  const db = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls++;
      const sql = strings.join("?");
      assert.match(sql, /AT TIME ZONE 'Asia\/Kolkata'/);
      assert.match(sql, /status = 'SUCCEEDED'/);
      assert.match(sql, /currency = 'INR'/);
      assert.match(sql, /"amountMinor" > 0/);
      assert.match(sql, /"paidAt" >= \?/);
      assert.match(sql, /"paidAt" < \?/);
      const { start, end } = paymentTrendWindow(asOf);
      assert.deepEqual(values, [start, end]);
      return [];
    },
  } as unknown as Parameters<typeof readPaymentTrends>[0];
  assert.equal((await readPaymentTrends(db, asOf)).daily.length, 30);
  assert.equal(calls, 1);
});
