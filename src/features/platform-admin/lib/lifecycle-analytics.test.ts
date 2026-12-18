import assert from "node:assert/strict";
import test from "node:test";

import { lifecycleWindow, summarizeLifecycle } from "./lifecycle-analytics";

test("lifecycle metrics use a matured cohort and a fixed follow-up window", () => {
  const window = lifecycleWindow(new Date("2026-12-09T00:00:00Z"));
  assert.equal(window.cohortStart.toISOString(), "2026-11-02T00:00:00.000Z");
  assert.equal(window.cohortEnd.toISOString(), "2026-12-02T00:00:00.000Z");
  assert.equal(
    window.cancellationStart.toISOString(),
    "2026-11-09T00:00:00.000Z",
  );
  assert.throws(() => lifecycleWindow(new Date("invalid")));
  assert.throws(() => lifecycleWindow(new Date(-8640000000000000)));
});

test("conversion rounds safely and has no rate without an eligible cohort", () => {
  const empty = {
    matured: BigInt(0),
    converted: BigInt(0),
    paidCancelledClinics: BigInt(0),
  };
  assert.equal(summarizeLifecycle(empty).conversion, null);
  assert.equal(
    summarizeLifecycle({
      ...empty,
      matured: BigInt(3),
      converted: BigInt(2),
    }).conversion,
    66.7,
  );
  assert.throws(() => summarizeLifecycle({ ...empty, converted: BigInt(1) }));
  assert.throws(() =>
    summarizeLifecycle({ ...empty, paidCancelledClinics: BigInt(-1) }),
  );
});
