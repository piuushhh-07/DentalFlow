import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import type { PrismaClient } from "@prisma/client";

import {
  readSupportQueue,
  supportOperatorIds,
  supportQueueFilters,
  supportQueueHref,
  supportTicketResultHref,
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
    page: 1,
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
      findMany: async (args: {
        orderBy: unknown;
        take: number;
        skip: number;
        select: {
          replies: {
            where: { senderRole: string };
          };
        };
      }) => {
        assert.deepEqual(args.orderBy, [
          { priority: "desc" },
          { createdAt: "asc" },
          { id: "asc" },
        ]);
        assert.equal(args.take, 51);
        assert.equal(args.skip, 0);
        assert.deepEqual(args.select.replies.where, {
          senderRole: "OPERATOR",
        });
        return [];
      },
    },
  } as unknown as Pick<PrismaClient, "supportTicket">;
  assert.deepEqual(await readSupportQueue(db, supportQueueFilters({})), {
    rows: [],
    page: 1,
    hasNext: false,
  });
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

        test("support queue UI does not expose operator identities", () => {
          const page = readFileSync(
            new URL(
              "../../../app/platform-admin/support/page.tsx",
              import.meta.url,
            ),
            "utf8",
          );
          assert.doesNotMatch(page, /actorUserId|Operator:/);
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

test("bounded support pagination preserves validated filters and hides the sentinel", async () => {
  const ticketId = "10000000-0000-4000-8000-000000000001";
  const filters = supportQueueFilters({
    page: "2",
    status: "ALL",
    priority: "HIGH",
    category: "TECHNICAL",
    ticketId,
  });
  assert.equal(filters.page, 2);
  assert.equal(supportQueueFilters({ page: "9999" }).page, 1000);
  for (const page of ["0", "-1", "2.5", ["2"], "99999"]) {
    assert.equal(supportQueueFilters({ page }).page, 1);
  }
  assert.equal(
    supportQueueHref(filters, 3),
    "/platform-admin/support?status=ALL&priority=HIGH&category=TECHNICAL&page=3&ticketId=" +
      ticketId,
  );
  const rows = Array.from({ length: 51 }, (_, index) => ({
    id: String(index),
  }));
  const db = {
    supportTicket: {
      findMany: async (args: { take: number; skip: number }) => {
        assert.equal(args.take, 51);
        assert.equal(args.skip, 50);
        return rows;
      },
    },
  } as unknown as Pick<PrismaClient, "supportTicket">;
  const result = await readSupportQueue(db, filters);
  assert.equal(result.rows.length, 50);
  assert.equal(result.hasNext, true);
  assert.equal(result.page, 2);
});

test("support action result focuses the exact ticket without accepting redirect paths", () => {
  const ticketId = "10000000-0000-4000-8000-000000000001";
  assert.equal(
    supportTicketResultHref(ticketId, "updated"),
    "/platform-admin/support?status=ALL&result=updated&ticketId=" + ticketId,
  );
  assert.equal(
    supportTicketResultHref("https://evil.test", "invalid"),
    "/platform-admin/support?status=ALL&result=invalid",
  );
});
