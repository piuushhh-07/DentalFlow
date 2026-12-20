// These are workload dimensions, not performance predictions. Timing evidence
// comes only from benchmark-tenant-queries.mjs against disposable PostgreSQL.
export const CAPACITY_STAGES = Object.freeze([10, 100, 1000, 10000]);
export const CAPACITY_WORKERS = 8;
export const CAPACITY_POOL_MAX = 4;

export function capacityRequestCount(clinicCount) {
  if (!CAPACITY_STAGES.includes(clinicCount)) {
    throw new Error("Unsupported clinic count.");
  }
  return Math.max(128, clinicCount);
}

export function capacityTenantPair(clinicCount, index) {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= capacityRequestCount(clinicCount)
  ) {
    throw new Error("Invalid operation index.");
  }
  // 7919 and every supported stage are coprime. This visits every
  // tenant once before repeating and spreads sequential operation indices.
  const tenant = (index * 7919) % clinicCount;
  return { tenant, foreign: (tenant + 1) % clinicCount };
}
