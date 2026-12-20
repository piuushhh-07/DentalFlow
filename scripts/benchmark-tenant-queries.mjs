import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { Pool } from "pg";
import {
  CAPACITY_POOL_MAX,
  CAPACITY_STAGES,
  CAPACITY_WORKERS,
  capacityRequestCount,
  capacityTenantPair,
} from "./synthetic-tenancy-capacity.mjs";

// Fixed disposable target. Never read DATABASE_URL or hosted credentials.
const pool = new Pool({
  host: "127.0.0.1",
  port: 5432,
  database: "dentalflow_capacity_fixture",
  user: "capacity_fixture",
  password: "capacity_fixture_only",
  ssl: false,
  max: CAPACITY_POOL_MAX,
  connectionTimeoutMillis: 5000,
  statement_timeout: 5000,
});
const percentile = (values, fraction) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
const p95 = (values) => percentile(values, 0.95);
const p99 = (values) => percentile(values, 0.99);
const rounded = (value) => Math.round(value * 100) / 100;

async function seed(from, to) {
  await pool.query(
    `
    INSERT INTO clinics (id, name, "publicBookingSlug", "updatedAt")
    SELECT gen_random_uuid(), 'Capacity fixture ' || n,
           'capacity-fixture-' || n, now()
    FROM generate_series($1::int, $2::int) n
    `,
    [from, to],
  );
  await pool.query(
    `
    INSERT INTO patients
      (id, "clinicId", "fullName", "phoneNumber", "normalizedPhone", "updatedAt")
    SELECT gen_random_uuid(), c.id, 'Synthetic patient ' || n,
           lpad(n::text, 10, '0'), '+91' || lpad(n::text, 10, '0'), now()
    FROM clinics c CROSS JOIN generate_series(1, 20) n
    WHERE c."publicBookingSlug" IN (
      SELECT 'capacity-fixture-' || n FROM generate_series($1::int, $2::int) n
    )
    `,
    [from, to],
  );
  await pool.query(
    `
    INSERT INTO appointments
      (id, "clinicId", "patientId", "scheduledAt", "durationMinutes",
       "dentistName", "chairLabel", type, "updatedAt")
    SELECT gen_random_uuid(), p."clinicId", p.id,
           '2026-12-17T03:30:00Z'::timestamptz, 30,
           'Synthetic dentist', 'Synthetic chair', 'Fixture', now()
    FROM patients p JOIN clinics c ON c.id = p."clinicId"
    WHERE p."normalizedPhone" <= '+910000000010'
      AND c."publicBookingSlug" IN (
        SELECT 'capacity-fixture-' || n FROM generate_series($1::int, $2::int) n
      )
    `,
    [from, to],
  );
  await pool.query("ANALYZE clinics; ANALYZE patients; ANALYZE appointments");
}

const queries = {
  patients: `SELECT id, "clinicId" FROM patients
     WHERE "clinicId" = $1 AND "archivedAt" IS NULL
     ORDER BY "fullName", id LIMIT 25`,
  appointments: `SELECT id, "clinicId" FROM appointments
     WHERE "clinicId" = $1
       AND "scheduledAt" >= '2026-12-16T18:30:00Z'
       AND "scheduledAt" < '2026-12-17T18:30:00Z'
     ORDER BY "scheduledAt", id LIMIT 25`,
  foreign: 'SELECT id FROM patients WHERE id = $1 AND "clinicId" = $2',
  foreignAppointment:
    'SELECT id FROM appointments WHERE id = $1 AND "clinicId" = $2',
};

// Keep the plan shape and counters, never the SQL, predicates or fixture IDs.
function summarizePlan(node) {
  return {
    type: node["Node Type"],
    index: node["Index Name"],
    rows: node["Actual Rows"],
    children: node.Plans?.map(summarizePlan),
  };
}

async function samplePlans(clinics) {
  const plans = {};
  const [clinic, other] = clinics;
  const patients = await pool.query(queries.patients, [clinic.id]);
  const appointments = await pool.query(queries.appointments, [clinic.id]);
  const samples = [
    ["patients", [clinic.id], 20],
    ["appointments", [clinic.id], 10],
    ["foreign", [patients.rows[0].id, other.id], 0],
    ["foreignAppointment", [appointments.rows[0].id, other.id], 0],
  ];
  for (const [name, params, expectedRows] of samples) {
    const sql = queries[name];
    const result = await pool.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`,
      params,
    );
    const [{ Plan: plan, "Execution Time": executionMs }] =
      result.rows[0]["QUERY PLAN"];
    assert.equal(plan["Actual Rows"], expectedRows);
    plans[name] = {
      executionMs,
      sharedHits: plan["Shared Hit Blocks"],
      sharedReads: plan["Shared Read Blocks"],
      plan: summarizePlan(plan),
    };
  }
  return plans;
}

async function benchmark(clinicCount) {
  const clinics = (await pool.query("SELECT id FROM clinics ORDER BY id")).rows;
  assert.equal(clinics.length, clinicCount);
  const latencies = [];
  const waits = [];
  const errors = [];
  const requestCount = capacityRequestCount(clinicCount);
  const visited = new Set();
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next++;
      if (index >= requestCount) return;
      const pair = capacityTenantPair(clinicCount, index);
      const clinic = clinics[pair.tenant];
      visited.add(clinic.id);
      const other = clinics[pair.foreign];
      const started = performance.now();
      let client;
      try {
        client = await pool.connect();
        waits.push(performance.now() - started);
        const patients = await client.query(queries.patients, [clinic.id]);
        const appointments = await client.query(queries.appointments, [
          clinic.id,
        ]);
        assert.equal(patients.rowCount, 20);
        assert.equal(appointments.rowCount, 10);
        for (const row of [...patients.rows, ...appointments.rows]) {
          assert.equal(row.clinicId, clinic.id);
        }
        const foreign = await client.query(queries.foreign, [
          patients.rows[0].id,
          other.id,
        ]);
        assert.equal(foreign.rowCount, 0);
        const foreignAppointment = await client.query(
          queries.foreignAppointment,
          [appointments.rows[0].id, other.id],
        );
        assert.equal(foreignAppointment.rowCount, 0);
        latencies.push(performance.now() - started);
      } catch {
        errors.push(index);
      } finally {
        client?.release();
      }
    }
  }
  const stageStarted = performance.now();
  await Promise.all(Array.from({ length: CAPACITY_WORKERS }, () => worker()));
  const durationMs = performance.now() - stageStarted;
  const report = {
    clinics: clinicCount,
    concurrency: CAPACITY_WORKERS,
    poolMax: CAPACITY_POOL_MAX,
    completed: latencies.length,
    uniqueClinicsExercised: visited.size,
    errors: errors.length,
    errorRate: errors.length / requestCount,
    p95OperationMs: latencies.length ? rounded(p95(latencies)) : null,
    p95PoolWaitMs: waits.length ? rounded(p95(waits)) : null,
    p99OperationMs: latencies.length ? rounded(p99(latencies)) : null,
    p99PoolWaitMs: waits.length ? rounded(p99(waits)) : null,
    operationsPerSecond:
      durationMs > 0 ? rounded((latencies.length * 1000) / durationMs) : null,
  };
  console.log(JSON.stringify(report));
  assert.equal(errors.length, 0, "Synthetic query or isolation failure");
  assert.equal(latencies.length, requestCount);
  assert.equal(visited.size, clinicCount);
  assert.ok(p95(latencies) <= 2000, "Operation latency stop threshold");
  assert.ok(p95(waits) <= 1000, "Pool wait stop threshold");
  console.log(
    JSON.stringify({ clinics: clinicCount, plans: await samplePlans(clinics) }),
  );
}

try {
  const identity = await pool.query(
    "SELECT current_database() AS db, current_user AS role",
  );
  assert.deepEqual(identity.rows, [
    { db: "dentalflow_capacity_fixture", role: "capacity_fixture" },
  ]);
  const existing = await pool.query(
    "SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'",
  );
  assert.equal(existing.rows[0].count, 0, "Refusing nonempty database");
  const schema = execFileSync(
    "./node_modules/.bin/prisma",
    [
      "migrate",
      "diff",
      "--from-empty",
      "--to-schema",
      "prisma/schema.prisma",
      "--script",
    ],
    {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        DATABASE_URL:
          "postgresql://capacity_fixture:capacity_fixture_only@127.0.0.1:5432/dentalflow_capacity_fixture",
        DIRECT_URL:
          "postgresql://capacity_fixture:capacity_fixture_only@127.0.0.1:5432/dentalflow_capacity_fixture",
      },
    },
  );
  await pool.query(schema);
  let previous = 0;
  for (const count of CAPACITY_STAGES) {
    // Bound fixture inserts independently of measured query latency.
    for (let from = previous + 1; from <= count; from += 250) {
      await seed(from, Math.min(from + 249, count));
    }
    await benchmark(count);
    previous = count;
  }
} finally {
  await pool.end();
}
