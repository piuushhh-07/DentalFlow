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

type PriceVariant = Readonly<{
  code: string;
  currency: string;
  interval: PlanInterval;
  intervalCount: number;
  amountMinor: number;
}>;

export function annualPlanSavings(
  annual: PriceVariant,
  plans: readonly PriceVariant[],
): number | null {
  if (
    annual.interval !== "YEAR" ||
    annual.intervalCount !== 1 ||
    !annual.code.endsWith("_ANNUAL")
  )
    return null;
  const monthly = plans.find(
    (plan) =>
      plan.code === annual.code.replace(/_ANNUAL$/, "_MONTHLY") &&
      plan.currency === annual.currency &&
      plan.interval === "MONTH" &&
      plan.intervalCount === 1,
  );
  if (
    !monthly ||
    !Number.isSafeInteger(monthly.amountMinor) ||
    !Number.isSafeInteger(annual.amountMinor) ||
    monthly.amountMinor <= 0 ||
    annual.amountMinor <= 0
  )
    return null;
  const savings = monthly.amountMinor * 12 - annual.amountMinor;
  return Number.isSafeInteger(savings) && savings > 0 ? savings : null;
}

export function planComparisonValue(
  entitlements: unknown,
  key: string,
  kind: "limit" | "feature",
): string {
  if (!entitlements || typeof entitlements !== "object") {
    return "Not specified";
  }
  const record = entitlements as Record<string, unknown>;
  if (kind === "feature") {
    const features = record.features;
    if (!features || typeof features !== "object") return "Not specified";
    const value = (features as Record<string, unknown>)[key];
    return value === true
      ? "Included"
      : value === false
        ? "Not included"
        : "Not specified";
  }
  const value = record[key];
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value.toLocaleString("en-IN");
  }
  return "Not specified";
}
