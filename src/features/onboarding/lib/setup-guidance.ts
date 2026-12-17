import type { SetupStepId } from "./setup-wizard";

type Guidance = Readonly<{
  title: string;
  instructions: readonly string[];
  note: string;
}>;

export const setupGuidance: Record<SetupStepId, Guidance> = {
  resources: {
    title: "Prepare your calendar",
    instructions: [
      "Add a dentist who will be available for appointments.",
      "Add a treatment chair and keep both resources active.",
      "Save the changes and check your setup progress.",
    ],
    note: "Only active dentists and chairs are required to complete setup.",
  },
  hours: {
    title: "Configure your working week",
    instructions: [
      "Choose your usual opening and closing times.",
      "Mark closed days and add any regular breaks.",
      "Save and review the hours in your clinic timezone.",
    ],
    note: "You can return to change working hours whenever your schedule changes.",
  },
  patient: {
    title: "Register a real patient when needed",
    instructions: [
      "Open the patient registration form.",
      "Enter only authorized and necessary patient information.",
      "Review the details before saving the record.",
    ],
    note: "Never create a fictitious patient to finish the setup guide.",
  },
  appointment: {
    title: "Schedule a real visit",
    instructions: [
      "Open the calendar when a patient needs an appointment.",
      "Select the patient, available dentist, chair and time.",
      "Review the appointment details and save.",
    ],
    note: "Skip this step until you have a real visit to schedule.",
  },
  team: {
    title: "Invite authorized staff",
    instructions: [
      "Open staff access settings and choose the invitation option.",
      "Enter the staff member's email and assign appropriate permissions.",
      "Confirm that accepted invitations belong to the intended staff members.",
    ],
    note: "Only invite staff who need clinic access. Email delivery requires configuration.",
  },
};

export function setupStepNavigation(
  clinicId: string,
  steps: readonly { id: SetupStepId; done: boolean; optional: boolean }[],
  currentId: SetupStepId,
) {
  const index = steps.findIndex((step) => step.id === currentId);
  const current = steps[index];
  if (!current) throw new Error("Unknown setup step.");
  const next = steps[index + 1];
  const previous = steps[index - 1];
  const href = (id: SetupStepId) => `/clinic/${clinicId}/setup?step=${id}`;
  return {
    previous: previous ? href(previous.id) : null,
    next: next
      ? {
          href: href(next.id),
          label: current.done
            ? "Next step"
            : current.optional
              ? "Skip optional step"
              : "Review next step",
        }
      : null,
  };
}
