import assert from "node:assert/strict";
import test from "node:test";
import {
  CAPACITY_POOL_MAX,
  CAPACITY_STAGES,
  CAPACITY_WORKERS,
  capacityRequestCount,
  capacityTenantPair,
} from "./synthetic-tenancy-capacity.mjs";

for (const count of CAPACITY_STAGES) {
  test(`benchmark workload covers all ${count} clinics and distinct foreign targets`, () => {
    const total = capacityRequestCount(count);
    const visited = new Set();
    const foreign = new Set();
    for (let index = 0; index < total; index++) {
      const pair = capacityTenantPair(count, index);
      assert.ok(pair.tenant >= 0 && pair.tenant < count);
      assert.ok(pair.foreign >= 0 && pair.foreign < count);
      assert.notEqual(pair.tenant, pair.foreign);
      if (index < count) assert.ok(!visited.has(pair.tenant));
      visited.add(pair.tenant);
      foreign.add(pair.foreign);
    }
    assert.equal(visited.size, count);
    assert.equal(foreign.size, count);
    assert.ok(total >= count && total >= 128);
  });
}

test("capacity configuration forces contention and rejects unsupported workload indices", () => {
  assert.ok(CAPACITY_WORKERS > CAPACITY_POOL_MAX);
  assert.throws(() => capacityRequestCount(5), /Unsupported clinic count/);
  for (const index of [-1, 0.5, capacityRequestCount(1000)]) {
    assert.throws(
      () => capacityTenantPair(1000, index),
      /Invalid operation index/,
    );
  }
});
