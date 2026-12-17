import assert from "node:assert/strict";
import test from "node:test";

import { matchesCouponCheckoutBinding } from "./coupon-checkout-binding";

const expected = {
  clinicId: "clinic",
  couponCode: "LAUNCH-10",
  ownerUserId: "owner",
  planCode: "STARTER_MONTHLY",
  originalMinor: 49900,
  providerOfferId: "offer_test123",
  redemptionKey: "a".repeat(64),
};
const reserved = { ...expected, status: "RESERVED" };
const redeemed = { ...expected, status: "REDEEMED" };

test("checkout retries must preserve the original coupon and owner", () => {
  assert.equal(matchesCouponCheckoutBinding([], null, false), true);
  assert.equal(matchesCouponCheckoutBinding([reserved], expected, false), true);
  assert.equal(matchesCouponCheckoutBinding([redeemed], expected, true), true);
  assert.equal(matchesCouponCheckoutBinding([reserved], expected, true), false);
  assert.equal(matchesCouponCheckoutBinding([reserved], null, false), false);
  assert.equal(matchesCouponCheckoutBinding([], expected, false), false);
  assert.equal(
    matchesCouponCheckoutBinding([reserved, redeemed], expected, false),
    false,
  );
  for (const changed of [
    { clinicId: "other-clinic" },
    { couponCode: "OTHER" },
    { ownerUserId: "another-owner" },
    { planCode: "PROFESSIONAL_MONTHLY" },
    { originalMinor: 99900 },
    { providerOfferId: "offer_other" },
    { redemptionKey: "b".repeat(64) },
    { status: "RELEASED" },
  ]) {
    assert.equal(
      matchesCouponCheckoutBinding(
        [{ ...reserved, ...changed }],
        expected,
        false,
      ),
      false,
    );
  }
});
