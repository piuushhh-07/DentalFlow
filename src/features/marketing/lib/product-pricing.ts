import { DENTALFLOW_COMMERCIAL_PLANS } from "../../billing/lib/billing-commercial-plans";
import { annualPlanSavings } from "../../billing/lib/plan-selection";

const plans = DENTALFLOW_COMMERCIAL_PLANS.map((plan) => ({
  ...plan,
  currency: "INR",
}));

export function publicPricingPlans() {
  return plans
    .filter((plan) => plan.interval === "MONTH")
    .map((monthly) => {
      const annual = plans.find(
        (plan) => plan.code === monthly.code.replace(/_MONTHLY$/, "_ANNUAL"),
      );
      return {
        code: monthly.code,
        name: monthly.displayName,
        description: monthly.description,
        monthlyAmount: monthly.amountMinor,
        annualAmount: annual?.amountMinor ?? null,
        annualSavings: annual ? annualPlanSavings(annual, plans) : null,
        entitlements: monthly.entitlements,
      };
    });
}

export const pricingLimitRows = [
  { key: "maxDentists", label: "Dentists" },
  { key: "maxStaff", label: "Staff" },
  { key: "maxPatients", label: "Patients" },
  { key: "maxBranches", label: "Clinic branches" },
] as const;
