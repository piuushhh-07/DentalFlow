import assert from "node:assert/strict";
import test from "node:test";

import {
  notificationCategory,
  notificationFilter,
} from "./billing-notification-history";

test("notification history uses fixed status filters and category labels", () => {
  assert.equal(notificationFilter("UNCERTAIN"), "UNCERTAIN");
  assert.equal(notificationFilter(["SENT"]), "ALL");
  assert.equal(notificationFilter("unknown"), "ALL");
  assert.equal(
    notificationCategory("billing-v1:clinic:subscription:PAYMENT_SUCCEEDED:id"),
    "Payment recorded",
  );
  for (const key of [
    "billing-v1:clinic:subscription:constructor:id",
    "billing-v1:clinic:subscription:__proto__:id",
    "fixture:private-value",
  ]) {
    assert.equal(notificationCategory(key), "Billing notification");
  }
});
