import assert from "node:assert/strict";
import test from "node:test";

import { setupWizard } from "./setup-wizard";

const empty = {
  hasDentist: false,
  hasChair: false,
  hasWorkingHours: false,
  hasPatient: false,
  hasAppointment: false,
  staff: 0,
};
const ready = { ...empty, hasDentist: true, hasChair: true };

test("a new clinic starts with two resource requirements", () => {
  const result = setupWizard(empty);
  assert.equal(result.completed, 0);
  assert.equal(result.total, 2);
  assert.equal(result.current.id, "resources");
  assert.equal(result.recommendation?.id, "resources");
  assert.equal(result.nextAction, "Set up a dentist");
});

test("progress resumes at the missing resource in either order", () => {
  const dentist = setupWizard({ ...empty, hasDentist: true });
  assert.equal(dentist.completed, 1);
  assert.equal(dentist.nextAction, "Set up a treatment chair");
  const chair = setupWizard({ ...empty, hasChair: true });
  assert.equal(chair.completed, 1);
  assert.equal(chair.nextAction, "Set up a dentist");
});

test("a clinic can finish with no patients, appointments or staff", () => {
  const result = setupWizard(ready);
  assert.equal(result.completed, result.total);
  assert.equal(result.nextAction, null);
  assert.equal(result.current.id, "resources");
  assert.deepEqual(
    result.steps.filter((step) => !step.optional).map((step) => step.id),
    ["resources"],
  );
  assert.deepEqual(
    result.steps.filter((step) => !step.done).map((step) => step.id),
    ["hours", "patient", "appointment", "team"],
  );
});

test("optional suggestions follow real activity without reopening completion", () => {
  for (const [hasPatient, hasAppointment, staff, expected] of [
    [false, false, 0, "patient"],
    [true, false, 0, "appointment"],
    [true, true, 0, "team"],
    [true, true, 1, null],
  ] as const) {
    const result = setupWizard({
      ...ready,
      hasWorkingHours: true,
      hasPatient,
      hasAppointment,
      staff,
    });
    assert.equal(result.recommendation?.id ?? null, expected);
    assert.equal(result.completed, 2);
    assert.equal(result.nextAction, null);
  }
  const withoutWorkingHours = setupWizard({
    ...ready,
    hasPatient: true,
    hasAppointment: true,
    staff: 1,
  });
  assert.equal(withoutWorkingHours.recommendation?.id, "hours");
  assert.equal(withoutWorkingHours.nextAction, null);
});

test("optional steps can be visited in any order and unknown links reopen resources", () => {
  for (const id of ["hours", "patient", "appointment", "team"]) {
    const state = setupWizard(empty, id);
    assert.equal(state.current.id, id);
    assert.equal(state.completed, 0);
    assert.equal(state.recommendation?.id, "resources");
  }
  assert.equal(setupWizard(ready, "unknown").current.id, "resources");
});

test("an inactive dentist or chair reopens setup despite clinic activity", () => {
  const busy = { ...ready, hasPatient: true, hasAppointment: true, staff: 3 };
  for (const key of ["hasDentist", "hasChair"]) {
    const state = setupWizard({ ...busy, [key]: false }, "team");
    assert.equal(state.completed, 1);
    assert.equal(state.recommendation?.id, "resources");
    assert.ok(state.nextAction);
  }
});

test("optional progress is separate from required clinic readiness", () => {
  const initial = setupWizard(ready);
  assert.equal(initial.optionalCompleted, 0);
  assert.equal(initial.optionalTotal, 4);
  const returning = setupWizard({
    ...ready,
    hasWorkingHours: true,
    staff: 1,
  });
  assert.equal(returning.optionalCompleted, 2);
  assert.equal(returning.completed, returning.total);
  assert.equal(returning.nextAction, null);
});
