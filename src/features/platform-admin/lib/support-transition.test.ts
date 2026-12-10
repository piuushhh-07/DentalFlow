import assert from "node:assert/strict";
import test from "node:test";

import {
  nextSupportStatus,
  supportTransitionInput,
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
