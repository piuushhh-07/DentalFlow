import assert from "node:assert/strict";
import test from "node:test";

import { capturedCouponTermsMatch } from "./coupon-renewal-terms";

const terms = {
  planCode: "STARTER_MONTHLY",
  originalMinor: 49900,
  providerOfferId: "offer_fixture",
};
const starter = { code: terms.planCode, amountMinor: terms.originalMinor };
const upgraded = { code: "PROFESSIONAL_MONTHLY", amountMinor: 99900 };

test("first discounted capture requires original plan and matching offer", () => {
  assert.equal(
    capturedCouponTermsMatch(terms, starter, 0, "offer_fixture", [
      "offer_fixture",
    ]),
    true,
  );
  assert.equal(
    capturedCouponTermsMatch(terms, upgraded, 0, "offer_fixture", [
      "offer_fixture",
    ]),
    false,
  );
  assert.equal(capturedCouponTermsMatch(terms, starter, 0, null, []), false);
  assert.equal(
    capturedCouponTermsMatch(terms, starter, 0, "offer_fixture", []),
    false,
  );
});

test("full-price renewal can use the effective plan after a one-cycle coupon", () => {
  assert.equal(capturedCouponTermsMatch(terms, upgraded, 1, null, []), true);
  assert.equal(
    capturedCouponTermsMatch(terms, upgraded, 2, "offer_fixture", []),
    true,
  );
  assert.equal(
    capturedCouponTermsMatch(terms, upgraded, 1, "offer_other", []),
    false,
  );
  assert.equal(
    capturedCouponTermsMatch(terms, upgraded, 1, null, ["offer_other"]),
    false,
  );
  assert.equal(capturedCouponTermsMatch(terms, upgraded, -1, null, []), false);
});
