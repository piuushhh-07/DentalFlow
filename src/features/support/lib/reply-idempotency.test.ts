import assert from "node:assert/strict";
import test from "node:test";

import { matchesSupportReply } from "./reply-idempotency";

test("support reply retries require the same sender, role and body", () => {
  const original = {
    actorUserId: "actor-fixture",
    senderRole: "CUSTOMER",
    body: "Please check my subscription.",
  };
  assert.equal(matchesSupportReply(original, { ...original }), true);
  for (const change of [
    { actorUserId: "other-actor" },
    { senderRole: "OPERATOR" },
    { body: "Different message" },
  ]) {
    assert.equal(
      matchesSupportReply(original, { ...original, ...change }),
      false,
    );
  }
});
