import assert from "node:assert/strict";
import test from "node:test";

import { setupGuidance, setupStepNavigation } from "./setup-guidance";
import { setupWizard } from "./setup-wizard";

const clinicId = "10000000-0000-4000-8000-000000000001";
const state = {
  hasDentist: false,
  hasChair: false,
  hasWorkingHours: false,
  hasPatient: false,
  hasAppointment: false,
  staff: 0,
};

test("every setup step has contextual instructions", () => {
  const wizard = setupWizard(state);
  for (const step of wizard.steps) {
    assert.ok(setupGuidance[step.id].instructions.length >= 3);
    assert.ok(setupGuidance[step.id].note);
  }
});

test("required setup is not labeled skippable and optional steps are", () => {
  const wizard = setupWizard(state);
  assert.deepEqual(setupStepNavigation(clinicId, wizard.steps, "resources"), {
    previous: null,
    next: {
      href: `/clinic/${clinicId}/setup?step=hours`,
      label: "Review next step",
    },
  });
  const hours = setupStepNavigation(clinicId, wizard.steps, "hours");
  assert.equal(hours.previous, `/clinic/${clinicId}/setup?step=resources`);
  assert.equal(hours.next?.label, "Skip optional step");
  assert.equal(setupStepNavigation(clinicId, wizard.steps, "team").next, null);
});

test("completed resources allow continuation without creating clinical data", () => {
  const wizard = setupWizard({
    ...state,
    hasDentist: true,
    hasChair: true,
  });
  assert.equal(wizard.completed, wizard.total);
  assert.equal(
    setupStepNavigation(clinicId, wizard.steps, "resources").next?.label,
    "Next step",
  );
});
