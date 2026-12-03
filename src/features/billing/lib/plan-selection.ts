type PlanInterval = "MONTH" | "YEAR";

export function selectBillingInterval<
  T extends { interval: PlanInterval; amountMinor: number },
>(plans: readonly T[], preference: PlanInterval) {
  const intervals = (["MONTH", "YEAR"] as const).filter((interval) =>
    plans.some((plan) => plan.interval === interval),
  );
  const selected = intervals.includes(preference) ? preference : intervals[0];
  return {
    intervals,
    selected,
    plans: plans
      .filter((plan) => plan.interval === selected)
      .sort((left, right) => left.amountMinor - right.amountMinor),
  };
}
