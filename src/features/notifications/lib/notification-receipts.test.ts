import assert from "node:assert/strict";
import test from "node:test";

import {
  notificationReceiptsEnabled,
  receiptSelection,
} from "./notification-receipts";

test("receipt writes require opt-in and fixed event keys", () => {
  assert.equal(notificationReceiptsEnabled({}), false);
  assert.equal(receiptSelection.safeParse("all").success, true);
  assert.equal(
    receiptSelection.safeParse(
      "support:10000000-0000-4000-8000-000000000001",
    ).success,
    true,
  );
  assert.equal(receiptSelection.safeParse("arbitrary").success, false);
  assert.equal(receiptSelection.safeParse("support:invalid").success, false);
});
