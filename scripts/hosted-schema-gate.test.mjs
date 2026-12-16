import assert from "node:assert/strict";
import { test } from "node:test";

import { runHostedSchemaGate } from "./hosted-schema-gate.mjs";

const checksum = "a".repeat(64);
const readExpected = () => new Map([["001_initial", checksum]]);
const row = {
  migration_name: "001_initial",
  checksum,
  finished_at: "2026-12-16",
  rolled_back_at: null,
};
const ready = { rows: [row], available: true };

test("local and disposable builds do not read a hosted database", async () => {
  assert.equal(
    await runHostedSchemaGate({
      environment: {},
      readState: () => assert.fail("Unexpected hosted connection"),
      readExpected: () => assert.fail("Unexpected inventory read"),
    }),
    "skipped",
  );
});

test("both hosted targets require the complete schema and ledger", async () => {
  for (const VERCEL_ENV of ["production", "preview"]) {
    assert.equal(
      await runHostedSchemaGate({
        environment: { VERCEL_ENV },
        readState: async () => ready,
        readExpected,
      }),
      "ready",
    );
    for (const state of [
      { ...ready, available: false },
      { ...ready, available: undefined },
      { ...ready, rows: [] },
      { ...ready, rows: [{ ...row, checksum: "b".repeat(64) }] },
      { ...ready, rows: [{ ...row, finished_at: null }] },
    ]) {
      await assert.rejects(
        runHostedSchemaGate({
          environment: { VERCEL_ENV },
          readState: async () => state,
          readExpected,
        }),
        /blocked an incompatible release/,
      );
    }
  }
});

test("connection and inventory failures block without leaking details", async () => {
  await assert.rejects(
    runHostedSchemaGate({
      environment: { VERCEL_ENV: "production" },
      readState: async () => {
        throw new Error("synthetic private connection details");
      },
      readExpected,
    }),
    { message: "Hosted schema gate could not verify migration readiness." },
  );
  await assert.rejects(
    runHostedSchemaGate({
      environment: { VERCEL_ENV: "preview" },
      readState: async () => ready,
      readExpected: () => {
        throw new Error("synthetic private inventory details");
      },
    }),
    { message: "Hosted schema gate could not verify migration readiness." },
  );
});
