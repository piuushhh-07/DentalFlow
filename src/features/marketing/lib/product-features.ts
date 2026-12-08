import { DENTALFLOW_COMMERCIAL_PLANS } from "../../billing/lib/billing-commercial-plans";

const monthlyPlans = DENTALFLOW_COMMERCIAL_PLANS.filter(
  (plan) => plan.interval === "MONTH",
);

type FeatureKey =
  keyof (typeof monthlyPlans)[number]["entitlements"]["features"];

export const coreWorkflows = [
  {
    title: "Patient records",
    description: "Manage patient profiles, contact details and care history.",
  },
  {
    title: "Appointments",
    description:
      "Schedule visits around dentist and treatment chair availability.",
  },
  {
    title: "Clinical documentation",
    description: "Record dental findings, treatment plans and prescriptions.",
  },
  {
    title: "Treatment finances",
    description: "Track estimates, recorded payments and outstanding balances.",
  },
  {
    title: "Follow-ups and recalls",
    description: "Organise treatment visits and preventive recall queues.",
  },
  {
    title: "Clinic team",
    description: "Manage clinic access with owner and staff roles.",
  },
];

const advancedWorkflows: readonly {
  key: FeatureKey;
  title: string;
  description: string;
}[] = [
  {
    key: "publicBooking",
    title: "Online booking requests",
    description: "Let patients request appointments for clinic review.",
  },
  {
    key: "fullInsuranceClaims",
    title: "Insurance management",
    description: "Organise providers, policies, claims and pre-authorisations.",
  },
  {
    key: "inventoryManagement",
    title: "Inventory",
    description: "Track supplies, stock batches and procurement.",
  },
  {
    key: "dentalLabManagement",
    title: "Dental laboratory",
    description: "Coordinate laboratory work associated with treatments.",
  },
  {
    key: "expenseManagement",
    title: "Expense management",
    description: "Record and review clinic expenses.",
  },
  {
    key: "advancedReports",
    title: "Advanced reporting",
    description: "Review available clinic operational reports.",
  },
  {
    key: "sterilisationTracking",
    title: "Sterilisation tracking",
    description: "Maintain records of sterilisation workflows.",
  },
  {
    key: "equipmentManagement",
    title: "Equipment",
    description: "Organise clinic equipment and maintenance records.",
  },
  {
    key: "advancedPermissions",
    title: "Advanced permissions",
    description: "Manage available role-based access controls.",
  },
];

export function commercialFeatureGroups() {
  return advancedWorkflows
    .map((feature) => ({
      ...feature,
      plans: monthlyPlans
        .filter((plan) => plan.entitlements.features[feature.key])
        .map((plan) => plan.displayName),
    }))
    .filter((feature) => feature.plans.length > 0);
}
