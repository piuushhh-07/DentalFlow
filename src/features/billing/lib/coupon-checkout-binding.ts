export type CouponCheckoutBinding = Readonly<{
  clinicId: string;
  couponCode: string;
  ownerUserId: string;
  planCode: string;
  originalMinor: number;
  providerOfferId: string;
  redemptionKey: string;
  status: string;
}>;

export function matchesCouponCheckoutBinding(
  bindings: readonly CouponCheckoutBinding[],
  expected: Omit<CouponCheckoutBinding, "status"> | null,
  checkoutLinked: boolean,
) {
  if (!expected) return bindings.length === 0;
  if (bindings.length !== 1) return false;
  const binding = bindings[0];
  return (
    binding.clinicId === expected.clinicId &&
    binding.couponCode === expected.couponCode &&
    binding.ownerUserId === expected.ownerUserId &&
    binding.planCode === expected.planCode &&
    binding.originalMinor === expected.originalMinor &&
    binding.providerOfferId === expected.providerOfferId &&
    binding.redemptionKey === expected.redemptionKey &&
    (binding.status === "REDEEMED" ||
      (!checkoutLinked && binding.status === "RESERVED"))
  );
}
