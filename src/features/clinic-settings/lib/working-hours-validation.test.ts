import assert from "node:assert/strict";
import test from "node:test";

import { hasConfiguredWorkingHours } from "./working-hours-validation";

const week = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((day) => ({
  day,
  closed: day === "SUN",
  open: "09:00",
  close: "18:00",
  breakStart: null,
  breakEnd: null,
}));

test("setup accepts a complete valid weekly schedule", () => {
  assert.equal(hasConfiguredWorkingHours(week), true);
  assert.equal(
    hasConfiguredWorkingHours(week.map((day) => ({ ...day, closed: true }))),
    true,
  );
});

test("incomplete or malformed working hours do not complete the optional step", () => {
  for (const value of [
    null,
    [],
    [{}],
    week.slice(0, 6),
    [...week.slice(0, 6), week[0]],
    [{ ...week[0], close: "08:00" }, ...week.slice(1)],
    [{ ...week[0], breakStart: "13:00" }, ...week.slice(1)],
  ]) {
    assert.equal(hasConfiguredWorkingHours(value), false);
  }
});
