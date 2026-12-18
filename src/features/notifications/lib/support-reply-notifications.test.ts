import assert from "node:assert/strict";
import test from "node:test";

import { readSupportReplyNotifications } from "./support-reply-notifications";

test("reply notices select only scoped operator metadata", async () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const createdAt = new Date(+now - 1_000);
  let calls = 0;
  const db = {
    supportTicketReply: {
      findMany: async (query: unknown) => {
        calls++;
        assert.deepEqual(query, {
          where: {
            clinicId: "clinic",
            senderRole: "OPERATOR",
            createdAt: {
              gte: new Date(+now - 30 * 86_400_000),
              lte: now,
            },
            ticket: {
              clinicId: "clinic",
              requesterUserId: "staff",
              requester: { active: true, revokedAt: null },
            },
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 20,
          select: { id: true, ticketId: true, createdAt: true },
        });
        return [{ id: "reply", ticketId: "ticket", createdAt }];
      },
    },
  } as unknown as Parameters<typeof readSupportReplyNotifications>[0];
  const events = await readSupportReplyNotifications(
    db,
    { clinicId: "clinic", userId: "staff" },
    new Date(+now - 30 * 86_400_000),
    now,
  );
  assert.deepEqual(events, [
    {
      key: "support-reply:reply",
      title: "DentalFlow support replied",
      detail: "Open your ticket conversation. Reference: ticket",
      section: "support",
      ticketId: "ticket",
      createdAt,
    },
  ]);
  assert.equal(calls, 1);
});
