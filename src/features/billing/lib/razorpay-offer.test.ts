import assert from "node:assert/strict";
import test from "node:test";

import {
  findRazorpaySubscriptionOffer,
  parseRazorpaySubscriptionOffer,
} from "./razorpay-offer";

const now = new Date("2026-12-16T00:00:00.000Z");
const offer = {
  entity: "offer",
  id: "offer_example123",
  status: "ACTIVE",
  currency: "INR",
  starts_at: "1797379200",
  ends_at: "1797465600",
  redemption_type: "SINGLE_USE",
  rules: {
    items: [
      {
        benefits: {
          items: [
            {
              type: "instant_discount",
              applicable_on: "cart",
              unit: "PERCENTAGE",
              value: "10",
            },
          ],
        },
      },
    ],
  },
};

test("verifies active, uncapped, single-use percentage subscription offers", () => {
  assert.deepEqual(parseRazorpaySubscriptionOffer(offer, offer.id, now), {
    id: offer.id,
    percentage: 10,
    startsAt: new Date("2026-12-16T00:00:00.000Z"),
    endsAt: new Date("2026-12-17T00:00:00.000Z"),
  });
  assert.equal(
    findRazorpaySubscriptionOffer(
      { entity: "collection", items: [offer], has_more: false },
      offer.id,
      now,
    )?.percentage,
    10,
  );
});

test("fails closed when provider offer duration or eligibility is unverifiable", () => {
  for (const invalid of [
    { ...offer, status: "INACTIVE" },
    { ...offer, redemption_type: "FOREVER" },
    { ...offer, currency: "USD" },
    {
      ...offer,
      rules: {
        items: [
          {
            benefits: {
              items: [
                {
                  ...offer.rules.items[0].benefits.items[0],
                  max_benefit_value: "1000",
                },
              ],
            },
          },
        ],
      },
    },
    {
      ...offer,
      rules: {
        items: [
          {
            benefits: {
              items: [
                {
                  ...offer.rules.items[0].benefits.items[0],
                  unit: "FIXED",
                },
              ],
            },
          },
        ],
      },
    },
  ]) {
    assert.equal(parseRazorpaySubscriptionOffer(invalid, offer.id, now), null);
  }
  assert.equal(
    parseRazorpaySubscriptionOffer(
      { ...offer, starts_at: "1797465600" },
      offer.id,
      now,
    ),
    null,
  );
});
