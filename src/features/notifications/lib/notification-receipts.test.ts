import assert from "node:assert/strict";
import test from "node:test";

import type { Prisma } from "@prisma/client";

import {
  markNotificationReceipts,
  notificationReceiptsEnabled,
  receiptSelection,
} from "./notification-receipts";

test("receipt writes require opt-in and fixed event keys", () => {
  assert.equal(notificationReceiptsEnabled({}), false);
  assert.equal(receiptSelection.safeParse("all").success, true);
  assert.equal(
    receiptSelection.safeParse("support:10000000-0000-4000-8000-000000000001")
      .success,
    true,
  );
  assert.equal(
    receiptSelection.safeParse(
      "support-reply:10000000-0000-4000-8000-000000000001",
    ).success,
    true,
  );
  assert.equal(receiptSelection.safeParse("arbitrary").success, false);
  assert.equal(receiptSelection.safeParse("support:invalid").success, false);
});

test("invalid selections and revoked memberships cannot write receipts", async () => {
  let reads = 0;
  const tx = {
    $queryRaw: async () => {
      reads++;
      return [];
    },
    notificationReadReceipt: {
      createMany: async () => assert.fail("unexpected receipt write"),
    },
  } as unknown as Prisma.TransactionClient;
  const identity = {
    clinicId: "10000000-0000-4000-8000-000000000001",
    userId: "10000000-0000-4000-8000-000000000002",
    role: "OWNER",
  };
  const options = { supportEnabled: true, now: new Date() };
  assert.equal(
    await markNotificationReceipts(tx, identity, "invalid", options),
    "invalid",
  );
  assert.equal(reads, 0);
  assert.equal(
    await markNotificationReceipts(tx, identity, "all", options),
    "denied",
  );
  assert.equal(reads, 1);
});
