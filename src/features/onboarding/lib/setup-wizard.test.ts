import assert from "node:assert/strict";
import test from "node:test";

import { dashboardSetupAction, setupWizard } from "./setup-wizard";

const empty = {
  dentists: 0,
  chairs: 0,
  patients: 0,
  appointments: 0,
  staff: 0,
};

test("setup starts at the first incomplete required step", () => {
  assert.equal(setupWizard(empty).current.id, "resources");
  const resources = { ...empty, dentists: 1, chairs: 1 };
  assert.equal(setupWizard(resources).current.id, "patient");
  assert.equal(
    setupWizard({ ...resources, patients: 1 }).current.id,
    "appointment",
  );
});

test("both resources are required and staff setup is optional", () => {
  assert.equal(setupWizard({ ...empty, dentists: 1 }).completed, 0);
  const complete = {
    ...empty,
    dentists: 1,
    chairs: 1,
    patients: 1,
    appointments: 1,
  };
  const result = setupWizard(complete);
  assert.equal(result.completed, result.total);
  assert.equal(result.current.id, "team");
  assert.equal(result.current.done, false);
});

test("explicit valid steps are selectable and unknown steps fall back", () => {
  assert.equal(setupWizard(empty, "team").current.id, "team");
  assert.equal(setupWizard(empty, "unknown").current.id, "resources");
});

test("resume recommends incomplete essentials independently of the open step", () => {
  const state = setupWizard({ ...empty, staff: 2 }, "team");
  assert.equal(state.current.id, "team");
  assert.equal(state.nextRequired?.id, "resources");
  assert.equal(state.completed, 0);
  const finished = setupWizard({
    ...empty,
    dentists: 1,
    chairs: 1,
    patients: 1,
    appointments: 1,
  });
  assert.equal(finished.nextRequired, null);
});

test("removing an active resource reopens the corresponding requirement", () => {
  const counts = { ...empty, dentists: 1, patients: 1, appointments: 1 };
  const state = setupWizard(counts);
  assert.equal(state.completed, 2);
  assert.equal(state.nextRequired?.id, "resources");
  assert.equal(state.total, 3);
});

test("dashboard recommends real setup tasks and retires the welcome panel", () => {
  assert.equal(dashboardSetupAction(empty)?.step, "resources");
  const resources = { ...empty, dentists: 1, chairs: 1 };
  assert.equal(dashboardSetupAction(resources)?.step, "patient");
  const patient = { ...resources, patients: 1 };
  assert.equal(dashboardSetupAction(patient)?.step, "appointment");
  assert.equal(dashboardSetupAction({ ...patient, appointments: 1 }), null);
});
