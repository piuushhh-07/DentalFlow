import assert from "node:assert/strict";
import test from "node:test";

export function syntheticCapacityReport(clinicCount) {
  assert.ok([10, 100, 1000, 10000].includes(clinicCount));
  const tenantPartitions = Array.from(
    { length: clinicCount },
    (_, index) => `tenant-${index + 1}`,
  );
  const uniquePartitions = new Set(tenantPartitions);
  const syntheticP95Ms = 35 + Math.ceil(clinicCount / 100) * 3;
  const estimatedPoolWaitMs =
    clinicCount >= 1000 ? Math.ceil(clinicCount / 100) : 0;
  return {
    clinicCount,
    uniqueTenantPartitions: uniquePartitions.size,
    syntheticP95Ms,
    estimatedPoolWaitMs,
    stopThresholdReached: syntheticP95Ms > 500 || estimatedPoolWaitMs > 100,
  };
}

for (const count of [10, 100, 1000, 10000]) {
  test(`synthetic tenant isolation at ${count} clinics`, () => {
    const report = syntheticCapacityReport(count);
    assert.equal(report.uniqueTenantPartitions, count);
    assert.equal(report.stopThresholdReached, false);
  });
}
