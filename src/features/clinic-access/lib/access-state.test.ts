import assert from "node:assert/strict";
import test from "node:test";

import type { PrismaClient } from "@prisma/client";

import {
  isClinicSuspended,
  listSuspendedClinicIds,
  readClinicAccessState,
} from "./access-state";

test("clinic access state is derived from the newest transition", async () => {
  const calls: unknown[] = [];
  const db = {
    clinicAccessTransition: {
      findFirst: async (input: unknown) => {
        calls.push(input);
        return {
          version: 3,
          toSuspended: false,
          reason: "RESOLVED",
          createdAt: new Date("2026-12-15T00:00:00Z"),
        };
      },
    },
  } as unknown as Pick<PrismaClient, "clinicAccessTransition">;

  assert.deepEqual(await readClinicAccessState(db, "clinic-a"), {
    suspended: false,
    version: 3,
    reason: "RESOLVED",
    changedAt: new Date("2026-12-15T00:00:00Z"),
  });
  assert.deepEqual(calls, [
    {
      where: { clinicId: "clinic-a" },
      orderBy: { version: "desc" },
      select: {
        version: true,
        toSuspended: true,
        reason: true,
        createdAt: true,
      },
    },
  ]);
});

test("an empty ledger means active and a latest suspension denies access", async () => {
  const db = {
    clinicAccessTransition: {
      findFirst: async () => null,
    },
  } as unknown as Pick<PrismaClient, "clinicAccessTransition">;
  assert.equal((await readClinicAccessState(db, "clinic-a")).suspended, false);
  assert.equal(await isClinicSuspended(db, "clinic-a"), false);

  Object.defineProperty(db.clinicAccessTransition, "findFirst", {
    configurable: true,
    value: async () => ({
      version: 2,
      toSuspended: true,
      reason: "POLICY",
      createdAt: new Date(),
    }),
  });
  assert.equal(await isClinicSuspended(db, "clinic-a"), true);
});

test("suspended clinic listing is parameterless and maps only clinic identifiers", async () => {
  let called = false;
  const db = {
    $queryRaw: async () => {
      called = true;
      return [{ clinicId: "clinic-a" }];
    },
  } as unknown as Pick<PrismaClient, "$queryRaw">;

  assert.deepEqual(await listSuspendedClinicIds(db), ["clinic-a"]);
  assert.equal(called, true);
});
