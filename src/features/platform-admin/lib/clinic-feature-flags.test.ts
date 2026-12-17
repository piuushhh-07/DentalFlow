import assert from "node:assert/strict";
import test from "node:test";

import {
  clinicFeatureFlagOperatorIds,
  parseClinicFeatureFlagTransitionInput,
  transitionClinicFeatureFlag,
} from "./clinic-feature-flags";

const clinicId = "20000000-0000-4000-8000-000000000001";
const actorId = "10000000-0000-4000-8000-000000000001";
const now = new Date("2026-01-01T00:00:00.000Z");
const validInput = {
  clinicId,
  flagKey: "CLINIC_SETUP_GUIDANCE",
  expectedVersion: 0,
  wasEnabled: false,
  enabled: true,
  expiresOn: "2026-01-15",
  reason: "PILOT",
  confirmed: true,
};

function transactionHarness(
  options: {
    grants?: Array<{ userId: string }>;
    clinics?: Array<{ id: string }>;
    latest?: {
      version: number;
      enabled: boolean;
      expiresAt: Date | null;
    } | null;
  } = {},
) {
  const calls: unknown[] = [];
  const tx = {
    $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.push({ strings: [...strings], values });
      if (strings.join("").includes("platform_operator_grants")) {
        return options.grants ?? [{ userId: actorId }];
      }
      return options.clinics ?? [{ id: clinicId }];
    },
    platformFeatureFlagTransition: {
      findFirst: async () => options.latest ?? null,
      create: async (args: unknown) => {
        calls.push(args);
        return { id: "transition-id" };
      },
    },
  } as unknown as Parameters<typeof transitionClinicFeatureFlag>[0];
  return { tx, calls };
}

test("feature-flag operators must also be explicitly allowlisted platform administrators", () => {
  const environment = {
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
    DENTALFLOW_PLATFORM_ADMIN_USER_IDS: actorId + "," + clinicId,
    DENTALFLOW_PLATFORM_FEATURE_FLAGS_ENABLED: "true",
    DENTALFLOW_PLATFORM_FEATURE_FLAGS_USER_IDS: actorId,
  };
  assert.deepEqual(clinicFeatureFlagOperatorIds(environment), [actorId]);
  assert.deepEqual(
    clinicFeatureFlagOperatorIds({
      ...environment,
      DENTALFLOW_PLATFORM_FEATURE_FLAGS_USER_IDS:
        actorId + ",30000000-0000-4000-8000-000000000003",
    }),
    [],
  );
  assert.deepEqual(
    clinicFeatureFlagOperatorIds({
      ...environment,
      DENTALFLOW_PLATFORM_FEATURE_FLAGS_ENABLED: "false",
    }),
    [],
  );
});

test("feature-flag transitions require a reason and a bounded valid expiry", () => {
  const parsed = parseClinicFeatureFlagTransitionInput(validInput, now);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(
      parsed.data.expiresAt?.toISOString(),
      "2026-01-15T18:29:59.999Z",
    );
  }
  for (const invalid of [
    { ...validInput, confirmed: false },
    { ...validInput, expiresOn: "2026-02-31" },
    { ...validInput, expiresOn: "9999-12-31" },
    { ...validInput, expiresOn: "2026-04-15" },
    { ...validInput, reason: "PAUSE" },
    { ...validInput, unexpected: "not allowed" },
  ]) {
    assert.equal(
      parseClinicFeatureFlagTransitionInput(invalid, now).success,
      false,
    );
  }
  assert.equal(
    parseClinicFeatureFlagTransitionInput(
      {
        ...validInput,
        enabled: false,
        expiresOn: "",
        reason: "PAUSE",
      },
      now,
    ).success,
    true,
  );
});

test("a confirmed change locks the viewer grant and clinic, then appends history", async () => {
  const parsed = parseClinicFeatureFlagTransitionInput(validInput, now);
  assert.equal(parsed.success, true);
  if (!parsed.success) return;

  const { tx, calls } = transactionHarness();
  assert.equal(
    await transitionClinicFeatureFlag(tx, actorId, parsed.data, now),
    "updated",
  );
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], {
    data: {
      clinicId,
      flagKey: "CLINIC_SETUP_GUIDANCE",
      actorUserId: actorId,
      version: 1,
      enabled: true,
      expiresAt: parsed.data.expiresAt,
      reason: "PILOT",
    },
    select: { id: true },
  });
});

test("missing grants, clinics, and stale versions cannot append flag history", async () => {
  const parsed = parseClinicFeatureFlagTransitionInput(validInput, now);
  assert.equal(parsed.success, true);
  if (!parsed.success) return;

  for (const harness of [
    transactionHarness({ grants: [] }),
    transactionHarness({ clinics: [] }),
    transactionHarness({
      latest: {
        version: 1,
        enabled: true,
        expiresAt: new Date("2026-01-15T18:29:59.999Z"),
      },
    }),
  ]) {
    const outcome = await transitionClinicFeatureFlag(
      harness.tx,
      actorId,
      parsed.data,
      now,
    );
    assert.notEqual(outcome, "updated");
    assert.equal(harness.calls.length, outcome === "denied" ? 1 : 2);
  }
});

test("an invalid scheduling clock cannot authorize a flag transition", async () => {
  const invalid = new Date(Number.NaN);
  assert.equal(
    parseClinicFeatureFlagTransitionInput(validInput, invalid).success,
    false,
  );
  const parsed = parseClinicFeatureFlagTransitionInput(validInput, now);
  assert.ok(parsed.success);
  const { tx, calls } = transactionHarness();
  assert.equal(
    await transitionClinicFeatureFlag(tx, actorId, parsed.data, invalid),
    "stale",
  );
  assert.equal(calls.length, 0);
});
