import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";
import {
  readBillingNotificationHealth,
  summarizeBillingNotificationHealth,
} from "./billing-notification-health";

const empty = {
  checkpointUpdatedAt: null,
  lastCompletedAt: null,
  due: BigInt(0),
  expired: BigInt(0),
  uncertain: BigInt(0),
  dead: BigInt(0),
};

test("no checkpoint is distinct from a completed scan", () => {
  assert.deepEqual(summarizeBillingNotificationHealth([empty]), {
    checkpointUpdatedAt: null,
    lastCompletedAt: null,
    due: 0,
    expired: 0,
    uncertain: 0,
    dead: 0,
  });
  const checkpointUpdatedAt = new Date("2026-12-18T00:03:00Z");
  const lastCompletedAt = new Date("2026-12-18T00:00:00Z");
  assert.deepEqual(
    summarizeBillingNotificationHealth([
      {
        ...empty,
        checkpointUpdatedAt,
        lastCompletedAt,
        due: BigInt(2),
        expired: BigInt(1),
        uncertain: BigInt(3),
        dead: BigInt(4),
      },
    ]),
    {
      checkpointUpdatedAt,
      lastCompletedAt,
      due: 2,
      expired: 1,
      uncertain: 3,
      dead: 4,
    },
  );
});

test("inconsistent or malformed observations cannot look healthy", () => {
  for (const rows of [
    [],
    [empty, empty],
    [{ ...empty, lastCompletedAt: new Date() }],
    [{ ...empty, checkpointUpdatedAt: new Date(Number.NaN) }],
    [{ ...empty, due: BigInt(-1) }],
    [{ ...empty, dead: BigInt(Number.MAX_SAFE_INTEGER) + BigInt(1) }],
  ]) {
    assert.throws(() => summarizeBillingNotificationHealth(rows));
  }
});

test("query uses one aggregate snapshot and a shared time cutoff", async () => {
  const now = new Date("2026-12-18T00:00:00Z");
  let calls = 0;
  const db = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls += 1;
      const sql = strings.join("?");
      assert.match(sql, /billing_notification_scan_checkpoint/);
      assert.match(sql, /status IN \('PENDING', 'RETRY'\)/);
      assert.match(sql, /"processingUntil" IS NULL/);
      assert.match(sql, /status = 'UNCERTAIN'/);
      assert.match(sql, /status = 'DEAD'/);
      assert.doesNotMatch(
        sql,
        /recipientUserId|clinicId|membershipId|intentKey|providerMessageId|SELECT \*/,
      );
      assert.deepEqual(values, [now, now]);
      return [empty];
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;
  assert.deepEqual(
    await readBillingNotificationHealth(db, now),
    summarizeBillingNotificationHealth([empty]),
  );
  assert.equal(calls, 1);
  await assert.rejects(
    readBillingNotificationHealth(db, new Date(Number.NaN)),
    /Invalid billing notification observation time/,
  );
  assert.equal(calls, 1);
});
