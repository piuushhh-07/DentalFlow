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
