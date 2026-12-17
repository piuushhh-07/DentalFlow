import assert from "node:assert/strict";
import test from "node:test";

import {
  readPaidClinicCohorts,
  summarizePaidClinicCohorts,
} from "./paid-clinic-cohorts";
import { paymentTrendWindow } from "./payment-trends";

test("cohorts separate repeat payers from period-only activity", () => {
  assert.deepEqual(
    summarizePaidClinicCohorts({
      prior: BigInt(3),
      current: BigInt(4),
      returning: BigInt(2),
    }),
    {
      prior: BigInt(3),
      current: BigInt(4),
      returning: BigInt(2),
      priorOnly: BigInt(1),
      currentOnly: BigInt(2),
      repeatRate: 66.7,
    },
  );
});

test("empty and invalid cohort counts fail safely", () => {
  const empty = {
    prior: BigInt(0),
    current: BigInt(0),
    returning: BigInt(0),
  };
  assert.equal(summarizePaidClinicCohorts(empty).repeatRate, null);
  assert.equal(
    summarizePaidClinicCohorts({
      ...empty,
      prior: BigInt(2),
    }).repeatRate,
    0,
  );
  assert.throws(() =>
    summarizePaidClinicCohorts({ ...empty, returning: BigInt(1) }),
  );
  assert.throws(() =>
    summarizePaidClinicCohorts({ ...empty, prior: BigInt(-1) }),
  );
});

test("cohort query groups by clinic within bounded IST periods", async () => {
  const asOf = new Date("2026-12-17T06:00:00Z");
  const { start, currentStart, end } = paymentTrendWindow(asOf);
  let calls = 0;
  const db = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls++;
      const sql = strings.join("?");
      assert.match(sql, /GROUP BY "clinicId"/);
      assert.match(sql, /status = 'SUCCEEDED'/);
      assert.match(sql, /currency = 'INR'/);
      assert.match(sql, /"amountMinor" > 0/);
      assert.match(sql, /WHERE prior AND current/);
      assert.deepEqual(values, [currentStart, currentStart, start, end]);
      return [{ prior: BigInt(2), current: BigInt(1), returning: BigInt(1) }];
    },
  } as unknown as Parameters<typeof readPaidClinicCohorts>[0];

  const report = await readPaidClinicCohorts(db, asOf);
  assert.equal(report.repeatRate, 50);
  assert.equal(report.priorOnly, BigInt(1));
  assert.equal(report.currentOnly, BigInt(0));
  assert.equal(calls, 1);
});
