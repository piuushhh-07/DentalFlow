import { createHash } from "node:crypto";

type CouponTerms = Readonly<{
  planCode: string;
  originalMinor: number;
  providerOfferId: string;
}>;

export function capturedCouponTermsMatch(
  terms: CouponTerms,
  effectivePlan: Readonly<{ code: string; amountMinor: number }>,
  priorSuccessfulPayments: number,
  subscriptionOfferId: string | null,
  paymentOfferIds: readonly string[],
): boolean {
  if (
    !Number.isSafeInteger(priorSuccessfulPayments) ||
    priorSuccessfulPayments < 0 ||
    paymentOfferIds.some((id) => id !== terms.providerOfferId)
  ) {
    return false;
  }

  if (priorSuccessfulPayments === 0) {
    return (
      terms.planCode === effectivePlan.code &&
      terms.originalMinor === effectivePlan.amountMinor &&
      subscriptionOfferId === terms.providerOfferId &&
      paymentOfferIds.includes(terms.providerOfferId)
    );
  }

  // The one-cycle discount has already been consumed. Renewals use the
  // effective plan's full price; the old offer may be absent or historical.
  return (
    subscriptionOfferId === null ||
    subscriptionOfferId === terms.providerOfferId
  );
}

type CouponBinding = CouponTerms &
  Readonly<{
    clinicId: string;
    couponCode: string;
    couponVersion: number;
    percent: number;
    discountDurationCycles: number;
    startsAt: Date;
    endsAt: Date;
    discountMinor: number;
    expectedMinor: number;
    termHash: string;
  }>;

// The same immutable first-cycle price applies to failed attempts and
// captures. A failed attempt does not consume the discount.
export function expectedCouponPaymentAmount(
  bindings: readonly CouponBinding[],
  clinicId: string,
  effectivePlan: Readonly<{ code: string; amountMinor: number }>,
  priorSuccessfulPayments: number,
  subscriptionOfferId: string | null,
  paymentOfferIds: readonly string[],
): number | null {
  if (bindings.length === 0) return effectivePlan.amountMinor;
  if (bindings.length !== 1 || bindings[0].clinicId !== clinicId) return null;
  const coupon = bindings[0];
  const recomputedHash = createHash("sha256")
    .update(
      JSON.stringify({
        code: coupon.couponCode,
        version: coupon.couponVersion,
        planCode: coupon.planCode,
        percent: coupon.percent,
        startsAt: coupon.startsAt.toISOString(),
        endsAt: coupon.endsAt.toISOString(),
        duration: coupon.discountDurationCycles,
        providerOfferId: coupon.providerOfferId,
        originalMinor: coupon.originalMinor,
        discountMinor: coupon.discountMinor,
        expectedMinor: coupon.expectedMinor,
      }),
    )
    .digest("hex");
  if (
    coupon.expectedMinor !== coupon.originalMinor - coupon.discountMinor ||
    coupon.discountDurationCycles !== 1 ||
    recomputedHash !== coupon.termHash ||
    !capturedCouponTermsMatch(
      coupon,
      effectivePlan,
      priorSuccessfulPayments,
      subscriptionOfferId,
      paymentOfferIds,
    )
  )
    return null;
  return priorSuccessfulPayments === 0
    ? coupon.expectedMinor
    : effectivePlan.amountMinor;
}
