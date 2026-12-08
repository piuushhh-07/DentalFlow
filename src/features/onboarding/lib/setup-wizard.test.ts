import assert from "node:assert/strict";
import test from "node:test";

import { setupWizard } from "./setup-wizard";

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
