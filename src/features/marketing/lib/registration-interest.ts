import { DENTALFLOW_COMMERCIAL_PLANS } from "../../billing/lib/billing-commercial-plans";

export function registrationInterest(value: unknown) {
  if (typeof value !== "string") return null;
  return (
    DENTALFLOW_COMMERCIAL_PLANS.find((plan) => plan.code === value) ?? null
  );
}

export function registrationInterestHref(code: string) {
  const plan = registrationInterest(code);
  return plan ? "/register?plan=" + plan.code : "/register";
}
