import assert from "node:assert/strict";
import test from "node:test";

import type { Prisma } from "@prisma/client";

import {
  nextSupportStatus,
  supportTransitionInput,
  transitionSupportTicket,
} from "./support-transition";

test("support transitions advance in one direction only", () => {
  assert.equal(nextSupportStatus("OPEN"), "IN_PROGRESS");
  assert.equal(nextSupportStatus("IN_PROGRESS"), "RESOLVED");
  assert.equal(nextSupportStatus("RESOLVED"), "CLOSED");
  assert.equal(nextSupportStatus("CLOSED"), null);
  assert.equal(
    supportTransitionInput.safeParse({
      ticketId: "invalid",
      fromStatus: "OPEN",
      toStatus: "IN_PROGRESS",
    }).success,
    false,
  );
});

test("support mutations stop before writes when the durable grant is absent", async () => {
  let reads = 0;
  const tx = {
    $queryRaw: async () => {
      reads++;
      return [];
    },
    supportTicket: {
      updateMany: async () => assert.fail("unexpected ticket mutation"),
    },
  } as unknown as Prisma.TransactionClient;
  const result = await transitionSupportTicket(
    tx,
    "10000000-0000-4000-8000-000000000001",
    {
      ticketId: "10000000-0000-4000-8000-000000000002",
      fromStatus: "OPEN",
      toStatus: "IN_PROGRESS",
    },
  );
  assert.equal(result, "denied");
  assert.equal(reads, 1);
});

test("a stale support status cannot create a transition audit entry", async () => {
  const tx = {
    $queryRaw: async () => [{}],
    supportTicket: { updateMany: async () => ({ count: 0 }) },
    supportTicketTransition: {
      create: async () => assert.fail("unexpected audit mutation"),
    },
  } as unknown as Prisma.TransactionClient;
  const result = await transitionSupportTicket(
    tx,
    "10000000-0000-4000-8000-000000000001",
    {
      ticketId: "10000000-0000-4000-8000-000000000002",
      fromStatus: "OPEN",
      toStatus: "IN_PROGRESS",
    },
  );
  assert.equal(result, "stale");
});
