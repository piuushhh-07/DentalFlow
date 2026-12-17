import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";
import { webhookLeaseMs } from "@/features/billing/lib/webhook-lease";
import { readWebhookBacklog, summarizeWebhookBacklog } from "./webhook-backlog";

test("webhook backlog includes zero counts for absent buckets", () => {
  assert.deepEqual(
    summarizeWebhookBacklog([
      { bucket: "FAILED", count: BigInt(2) },
      { bucket: "PROCESSING_STALE", count: BigInt(1) },
    ]),
    {
      FAILED: 2,
      PENDING_OVERDUE: 0,
      PROCESSING_STALE: 1,
      PROCESSING_MISSING_LEASE: 0,
    },
  );
});

test("rejects invalid or duplicate aggregate buckets", () => {
  for (const rows of [
    [{ bucket: "UNKNOWN", count: BigInt(1) }],
    [{ bucket: "FAILED", count: BigInt(-1) }],
    [
      { bucket: "FAILED", count: BigInt(1) },
      { bucket: "FAILED", count: BigInt(1) },
    ],
    [{ bucket: "FAILED", count: BigInt(Number.MAX_SAFE_INTEGER) + BigInt(1) }],
  ]) {
    assert.throws(() => summarizeWebhookBacklog(rows));
  }
});

test("backlog query uses the shared lease cutoff and aggregate-only SQL", async () => {
  const now = new Date("2026-12-13T00:00:00Z");
  let calls = 0;
  const db = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls += 1;
      const sql = strings.join("?");
      assert.match(sql, /GROUP BY bucket/);
      assert.match(sql, /"processingStartedAt" IS NULL/);
      assert.doesNotMatch(sql, /payload|providerEventId|lastError/);
      assert.deepEqual(values, [
        new Date(now.getTime() - webhookLeaseMs),
        new Date(now.getTime() - webhookLeaseMs),
      ]);
      return [];
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  assert.deepEqual(
    await readWebhookBacklog(db, now),
    summarizeWebhookBacklog([]),
  );
  assert.equal(calls, 1);
});

test("invalid observation time fails before reading webhook data", async () => {
  const db = {
    $queryRaw: async () => assert.fail("unexpected database query"),
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  await assert.rejects(
    readWebhookBacklog(db, new Date(Number.NaN)),
    /Invalid webhook backlog observation time/,
  );
});
