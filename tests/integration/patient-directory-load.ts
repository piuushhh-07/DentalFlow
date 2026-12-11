import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { prisma } from "@/lib/db/prisma";
import { listClinicPatients } from "@/features/patients/lib/patient-repository";
import { PATIENT_PAGE_SIZE } from "@/features/patients/lib/patient-validation";

export async function exercisePatientDirectoryLoad(
  clinicAId: string,
  clinicBId: string,
) {
  assert.equal(
    process.env.DENTALFLOW_INTEGRATION_RUNNER,
    "verified-disposable-supabase-target",
  );
  assert.equal(process.env.DENTALFLOW_TEST_LOCAL, "true");
  assert.notEqual(clinicAId, clinicBId);
  const clinicIds = [clinicAId, clinicBId];
  const rowsPerClinic = 300;
  const name = "Synthetic directory load " + randomUUID();
  const createdAt = new Date("2026-01-01T00:00:00.000Z");
  const rows = clinicIds.flatMap((clinicId) =>
    Array.from({ length: rowsPerClinic }, (_, i) => ({
      id: randomUUID(),
      clinicId,
      fullName: name,
      phoneNumber: "+91" + String(9000000000 + i),
      normalizedPhone: "+91" + String(9000000000 + i),
      createdAt,
    })),
  );
  const ids = rows.map((row) => row.id);
  const samples: number[] = [];
  try {
    await prisma.patient.createMany({ data: rows });
    const pageCount = Math.ceil(rowsPerClinic / PATIENT_PAGE_SIZE);
    const jobs = clinicIds.flatMap((clinicId) =>
      Array.from({ length: pageCount }, (_, i) => ({
        clinicId,
        page: i + 1,
      })),
    );
    const observed = new Map<string, string[]>([
      [clinicAId, []],
      [clinicBId, []],
    ]);
    // Bound parallelism: each directory call performs a count and list.
    for (let offset = 0; offset < jobs.length; offset += 6) {
      const batch = await Promise.all(
        jobs.slice(offset, offset + 6).map(async ({ clinicId, page }) => {
          const started = performance.now();
          const result = await listClinicPatients(clinicId, name, page);
          samples.push(performance.now() - started);
          assert.equal(result.pagination.totalCount, rowsPerClinic);
          assert.equal(result.pagination.page, page);
          assert.equal(result.patients.length, PATIENT_PAGE_SIZE);
          return { clinicId, ids: result.patients.map((row) => row.id) };
        }),
      );
      for (const result of batch) {
        observed.get(result.clinicId)!.push(...result.ids);
      }
    }
    for (const clinicId of clinicIds) {
      const expected = rows
        .filter((row) => row.clinicId === clinicId)
        .map((row) => row.id)
        .sort();
      assert.deepEqual(observed.get(clinicId), expected);
    }
    const last = await listClinicPatients(clinicAId, name, pageCount + 1);
    assert.equal(last.pagination.page, pageCount);
    assert.deepEqual(
      last.patients.map((row) => row.id),
      observed.get(clinicAId)!.slice(-PATIENT_PAGE_SIZE),
    );
    samples.sort((a, b) => a - b);
    console.info(
      "Synthetic directory baseline",
      JSON.stringify({
        clinics: clinicIds.length,
        rowsPerClinic,
        requests: samples.length,
        concurrency: 6,
        p50Ms: Math.round(samples[Math.ceil(samples.length * 0.5) - 1]),
        p95Ms: Math.round(samples[Math.ceil(samples.length * 0.95) - 1]),
        maxMs: Math.round(samples[samples.length - 1]),
      }),
    );
  } finally {
    await prisma.patient.deleteMany({
      where: { id: { in: ids }, clinicId: { in: clinicIds } },
    });
  }
}
