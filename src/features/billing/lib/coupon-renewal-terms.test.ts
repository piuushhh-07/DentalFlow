import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";

import {
  capturedCouponTermsMatch,
  expectedCouponPaymentAmount,
} from "./coupon-renewal-terms";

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

const firstCycle = {
  ...terms,
  clinicId: "clinic-a",
  couponCode: "FIXTURE10",
  couponVersion: 1,
  percent: 10,
  discountDurationCycles: 1,
  startsAt: new Date("2026-01-01T00:00:00Z"),
  endsAt: new Date("2026-02-01T00:00:00Z"),
  discountMinor: 4990,
  expectedMinor: 44910,
};
const binding = {
  ...firstCycle,
  termHash: createHash("sha256")
    .update(
      JSON.stringify({
        code: firstCycle.couponCode,
        version: firstCycle.couponVersion,
        planCode: firstCycle.planCode,
        percent: firstCycle.percent,
        startsAt: firstCycle.startsAt.toISOString(),
        endsAt: firstCycle.endsAt.toISOString(),
        duration: firstCycle.discountDurationCycles,
        providerOfferId: firstCycle.providerOfferId,
        originalMinor: firstCycle.originalMinor,
        discountMinor: firstCycle.discountMinor,
        expectedMinor: firstCycle.expectedMinor,
      }),
    )
    .digest("hex"),
};

test("failed attempts and capture share the immutable first-cycle price until a success", () => {
  const firstAttempt = () =>
    expectedCouponPaymentAmount(
      [binding],
      "clinic-a",
      starter,
      0,
      terms.providerOfferId,
      [terms.providerOfferId],
    );
  assert.equal(firstAttempt(), 44910);
  assert.equal(firstAttempt(), 44910, "failure did not consume the discount");
  assert.equal(
    expectedCouponPaymentAmount([binding], "clinic-a", upgraded, 1, null, []),
    99900,
  );
  assert.equal(
    expectedCouponPaymentAmount([], "clinic-a", starter, 0, null, []),
    49900,
  );
});

test("discounted receipt rejects foreign, ambiguous, tampered and unconfirmed bindings", () => {
  const resolve = (
    bindings: readonly (typeof binding)[],
    offer: string | null = terms.providerOfferId,
    paymentOffers: string[] = [terms.providerOfferId],
  ) =>
    expectedCouponPaymentAmount(
      bindings,
      "clinic-a",
      starter,
      0,
      offer,
      paymentOffers,
    );
  assert.equal(resolve([{ ...binding, clinicId: "clinic-b" }]), null);
  assert.equal(resolve([binding, binding]), null);
  assert.equal(resolve([{ ...binding, expectedMinor: 1 }]), null);
  assert.equal(resolve([{ ...binding, discountDurationCycles: 2 }]), null);
  assert.equal(resolve([{ ...binding, termHash: "0".repeat(64) }]), null);
  assert.equal(resolve([binding], null, []), null);
  assert.equal(
    resolve([binding], terms.providerOfferId, ["offer_other"]),
    null,
  );
});
