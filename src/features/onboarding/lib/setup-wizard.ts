export const setupSteps = [
  {
    id: "resources",
    title: "Dentists and chairs",
    description: "Configure at least one active dentist and treatment chair.",
    optional: false,
  },
  {
    id: "patient",
    title: "First patient",
    description: "Create a patient record using authorized patient details.",
    optional: false,
  },
  {
    id: "appointment",
    title: "First appointment",
    description: "Schedule a visit using the clinic calendar.",
    optional: false,
  },
  {
    id: "team",
    title: "Team access",
    description: "Invite staff when your clinic needs additional team members.",
    optional: true,
  },
] as const;

export type SetupStepId = (typeof setupSteps)[number]["id"];

export type SetupCounts = {
  dentists: number;
  chairs: number;
  patients: number;
  appointments: number;
  staff: number;
};

export function setupWizard(counts: SetupCounts, requested?: string) {
  const steps = setupSteps.map((step) => ({
    ...step,
    done:
      step.id === "resources"
        ? counts.dentists > 0 && counts.chairs > 0
        : step.id === "patient"
          ? counts.patients > 0
          : step.id === "appointment"
            ? counts.appointments > 0
            : counts.staff > 0,
  }));
  const required = steps.filter((step) => !step.optional);
  const completed = required.filter((step) => step.done).length;
  const nextRequired = required.find((step) => !step.done) ?? null;
  const current =
    steps.find((step) => step.id === requested) ??
    nextRequired ??
    steps[steps.length - 1];
  return { steps, current, completed, total: required.length, nextRequired };
}

export function dashboardSetupAction(counts: SetupCounts) {
  const progress = setupWizard(counts);
  if (!progress.nextRequired) return null;
  const actions = {
    resources: "Configure dentists and chairs",
    patient: "Register your first patient",
    appointment: "Schedule your first appointment",
    team: "Manage staff access",
  };
  return {
    step: progress.nextRequired.id,
    label: actions[progress.nextRequired.id],
    completed: progress.completed,
    total: progress.total,
  };
}
