import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@prisma/client";

import {
  readSupportQueue,
  supportOperatorIds,
  supportQueueFilters,
} from "./support-queue";

test("support queue requires its own valid allowlist", () => {
  const id = "10000000-0000-4000-8000-000000000001";
  const env = {
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
    DENTALFLOW_PLATFORM_SUPPORT_ENABLED: "true",
    DENTALFLOW_PLATFORM_SUPPORT_USER_IDS: id,
  };
  assert.deepEqual(supportOperatorIds({}), []);
  assert.deepEqual(supportOperatorIds(env), [id]);
  assert.deepEqual(
    supportOperatorIds({ ...env, DENTALFLOW_PLATFORM_SUPPORT_USER_IDS: "bad" }),
    [],
  );
});

test("support filters default to open and reject malformed clinic identifiers", () => {
  assert.deepEqual(supportQueueFilters({}), {
    status: "OPEN",
    priority: "ALL",
    category: "ALL",
    clinicId: "",
    ticketId: "",
  });
  assert.throws(() => supportQueueFilters({ clinicId: "invalid" }));
  assert.throws(() => supportQueueFilters({ ticketId: "invalid" }));
});

test("latest reply windows keep recent messages in chronological order", async () => {
  const { latestReplies } = await import("../../support/lib/latest-replies");
  const newestFirst = [5, 4, 3, 2, 1];
  assert.deepEqual(latestReplies(newestFirst, 3), [3, 4, 5]);
  assert.deepEqual(newestFirst, [5, 4, 3, 2, 1]);
});

test("support queue prioritizes high-priority tickets while preserving oldest-first order", async () => {
  const db = {
    supportTicket: {
      findMany: async (args: { orderBy: unknown; take: number }) => {
        assert.deepEqual(args.orderBy, [
          { priority: "desc" },
          { createdAt: "asc" },
          { id: "asc" },
        ]);
        assert.equal(args.take, 50);
        return [];
      },
    },
  } as unknown as Pick<PrismaClient, "supportTicket">;
  assert.deepEqual(await readSupportQueue(db, supportQueueFilters({})), []);
});

test("support category filter is allowlisted and combined with queue scope", async () => {
  const clinicId = "10000000-0000-4000-8000-000000000001";
  assert.throws(() => supportQueueFilters({ category: "OTHER" }));
  assert.throws(() =>
    supportQueueFilters({ category: ["ACCOUNT", "TECHNICAL"] }),
  );
  const db = {
    supportTicket: {
      findMany: async (args: { where: unknown }) => {
        assert.deepEqual(args.where, {
          status: "OPEN",
          priority: "HIGH",
          category: "SUBSCRIPTION",
          clinicId,
        });
        return [];
      },
    },
  } as unknown as Pick<PrismaClient, "supportTicket">;
  await readSupportQueue(
    db,
    supportQueueFilters({
      clinicId,
      priority: "HIGH",
      category: "SUBSCRIPTION",
    }),
  );
});
