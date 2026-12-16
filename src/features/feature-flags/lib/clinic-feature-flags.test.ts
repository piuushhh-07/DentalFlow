import assert from "node:assert/strict";
import test from "node:test";

import {
  isClinicFeatureFlagEnabled,
  resolveClinicFeatureFlagStates,
  type ClinicFeatureFlagTransition,
} from "./clinic-feature-flags";

const now = new Date("2026-12-15T12:00:00.000Z");

test("clinic feature flags default to disabled without a transition", () => {
  const flags = resolveClinicFeatureFlagStates([], now);
  assert.deepEqual(flags, {
    CLINIC_SETUP_GUIDANCE: {
      enabled: false,
      expiresAt: null,
      version: 0,
    },
    PLATFORM_CAMPAIGNS: {
      enabled: false,
      expiresAt: null,
      version: 0,
    },
  });
});

test("only the latest transition is evaluated and enabled flags expire", () => {
  const transitions: ClinicFeatureFlagTransition[] = [
    {
      flagKey: "CLINIC_SETUP_GUIDANCE",
      enabled: true,
      expiresAt: new Date("2026-12-20T12:00:00.000Z"),
      version: 1,
    },
    {
      flagKey: "CLINIC_SETUP_GUIDANCE",
      enabled: true,
      expiresAt: new Date("2026-12-15T11:59:59.000Z"),
      version: 2,
    },
  ];

  assert.equal(
    resolveClinicFeatureFlagStates(transitions, now).CLINIC_SETUP_GUIDANCE
      .enabled,
    false,
  );
  assert.equal(
    resolveClinicFeatureFlagStates(transitions, now).CLINIC_SETUP_GUIDANCE
      .version,
    2,
  );
  assert.equal(
    isClinicFeatureFlagEnabled(
      { enabled: true, expiresAt: new Date("2026-12-20T12:00:00.000Z") },
      now,
    ),
    true,
  );
});
