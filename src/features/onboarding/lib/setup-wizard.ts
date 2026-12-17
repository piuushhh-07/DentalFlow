export const setupSteps = [
  {
    id: "resources",
    title: "Dentists and chairs",
    description:
      "Add or activate one dentist and one treatment chair for your calendar.",
    optional: false,
  },
  {
    id: "hours",
    title: "Working hours",
    description:
      "Set your opening hours, closed days and breaks in your clinic timezone.",
    optional: true,
  },
  {
    id: "patient",
    title: "First patient",
    description:
      "When a patient visits, register them using only details you are authorized to record.",
    optional: true,
  },
  {
    id: "appointment",
    title: "First appointment",
    description:
      "When you have a visit to book, select the patient, dentist, chair and time in the calendar.",
    optional: true,
  },
  {
    id: "team",
    title: "Team access",
    description: "Invite reception or clinical staff when you are ready.",
    optional: true,
  },
] as const;

export type SetupStepId = (typeof setupSteps)[number]["id"];

type SetupState = Readonly<{
  hasDentist: boolean;
  hasChair: boolean;
  hasWorkingHours: boolean;
  hasPatient: boolean;
  hasAppointment: boolean;
  staff: number;
}>;

export function setupWizard(state: SetupState, requested?: string) {
  // Only active resources determine readiness. Clinical work can start later.
  const essentials = [
    { title: "Dentist", done: state.hasDentist, action: "Set up a dentist" },
    {
      title: "Treatment chair",
      done: state.hasChair,
      action: "Set up a treatment chair",
    },
  ];
  const completed = essentials.filter((item) => item.done).length;
  const total = essentials.length;
  const done = {
    resources: completed === total,
    hours: state.hasWorkingHours,
    patient: state.hasPatient,
    appointment: state.hasAppointment,
    team: state.staff > 0,
  } satisfies Record<SetupStepId, boolean>;
  const steps = setupSteps.map((step) => ({ ...step, done: done[step.id] }));
  const nextAction = essentials.find((item) => !item.done)?.action ?? null;
  const recommendation = steps.find((step) => !step.done) ?? null;
  // Returning to the guide never opens a clinical workflow automatically.
  const current = steps.find((step) => step.id === requested) ?? steps[0];
  return {
    steps,
    current,
    completed,
    total,
    essentials,
    nextAction,
    recommendation,
    optionalCompleted: steps.filter((step) => step.optional && step.done)
      .length,
    optionalTotal: steps.filter((step) => step.optional).length,
  };
}
