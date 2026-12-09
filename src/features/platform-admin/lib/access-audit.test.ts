import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";

import { recordPlatformAccess } from "./access-audit";

test("audit writes only the fixed operator access fields", async () => {
  const calls: unknown[] = [];
  const db = {
    platformOperatorAudit: {
      create: async (args: unknown) => {
        calls.push(args);
        return { id: "audit-id" };
      },
    },
  } as unknown as Pick<PrismaClient, "platformOperatorAudit">;
  const actor = "00000000-0000-4000-8000-000000000001";
  await recordPlatformAccess(db, actor, "VIEW_OVERVIEW", "AUTHORIZED");
  await recordPlatformAccess(db, actor, "VIEW_RECORDED_RECEIPTS", "DENIED");
  assert.deepEqual(calls, [
    {
      data: {
        actorUserId: actor,
        permission: "VIEW_OVERVIEW",
        outcome: "AUTHORIZED",
      },
      select: { id: true },
    },
    {
      data: {
        actorUserId: actor,
        permission: "VIEW_RECORDED_RECEIPTS",
        outcome: "DENIED",
      },
      select: { id: true },
    },
  ]);
});

test("audit insertion failures propagate instead of granting access", async () => {
  const db = {
    platformOperatorAudit: {
      create: async () => {
        throw new Error("Unavailable");
      },
    },
  } as unknown as Pick<PrismaClient, "platformOperatorAudit">;
  await assert.rejects(
    recordPlatformAccess(db, "actor", "VIEW_OVERVIEW", "AUTHORIZED"),
    /Unavailable/,
  );
});
