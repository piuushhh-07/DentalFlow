import assert from "node:assert/strict";
import test from "node:test";

import { demoStepIndex, demoSteps } from "./product-demo";

test("product tour navigation remains within the five sample workflows", () => {
  assert.equal(demoSteps.length, 5);
  assert.equal(demoStepIndex(0, -1), 0);
  assert.equal(demoStepIndex(0, 1), 1);
  assert.equal(demoStepIndex(4, 1), 4);
  assert.equal(demoStepIndex(4, -1), 3);
  assert.equal(demoStepIndex(-1, 1), 0);
  assert.equal(demoStepIndex(Number.NaN, 1), 0);
});

test("fictional demo tables have consistent rows and unique steps", () => {
  assert.equal(new Set(demoSteps.map((step) => step.id)).size, 5);
  for (const step of demoSteps) {
    for (const row of step.rows) {
      assert.equal(row.length, step.columns.length);
    }
  }
});
