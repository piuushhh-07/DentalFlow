import assert from "node:assert/strict";
import test from "node:test";

import type { Prisma } from "@prisma/client";

import { platformAdminIds } from "./authorization";
import {
  clinicAccessOperatorIds,
  clinicAccessTransitionInput,
  transitionClinicAccess,
} from "./clinic-access";

const clinicId = "20000000-0000-4000-8000-000000000001";
const actorId = "10000000-0000-4000-8000-000000000001";
const input = {
  clinicId,
  expectedVersion: 0,
  wasSuspended: false,
  suspended: true,
  reason: "SECURITY",
  confirmed: true,
} as const;

function transactionHarness(
  options: {
    grants?: Array<{ userId: string }>;
    clinics?: Array<{ id: string }>;
    latest?: { version: number; toSuspended: boolean } | null;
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
    clinicAccessTransition: {
      findFirst: async () => options.latest ?? null,
      create: async (args: unknown) => {
        calls.push(args);
        return { id: "transition-id" };
      },
    },
  } as unknown as ClinicAccessTransaction;
  return { tx, calls };
}

type ClinicAccessTransaction = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "clinicAccessTransition"
>;

test("clinic access operators require a separate allowlist inside platform administrators", () => {
  const environment = {
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: "true",
    DENTALFLOW_PLATFORM_ADMIN_USER_IDS: actorId + "," + clinicId,
    DENTALFLOW_PLATFORM_CLINIC_ACCESS_ENABLED: "true",
    DENTALFLOW_PLATFORM_CLINIC_ACCESS_USER_IDS: actorId,
  };
  assert.deepEqual(clinicAccessOperatorIds(environment), [actorId]);
  assert.deepEqual(
    clinicAccessOperatorIds({
      ...environment,
      DENTALFLOW_PLATFORM_CLINIC_ACCESS_USER_IDS:
        actorId + ",30000000-0000-4000-8000-000000000003",
    }),
    [],
  );
  assert.deepEqual(
    clinicAccessOperatorIds({
      ...environment,
      DENTALFLOW_PLATFORM_CLINIC_ACCESS_ENABLED: "false",
    }),
    [],
  );
  assert.deepEqual(platformAdminIds({}), []);
});

test("access transition input requires confirmation and a state-specific fixed reason", () => {
  assert.equal(clinicAccessTransitionInput.safeParse(input).success, true);
  for (const invalid of [
    { ...input, confirmed: false },
    { ...input, suspended: false },
    { ...input, reason: "CUSTOM_REASON" },
    { ...input, patientName: "must not be accepted" },
  ]) {
    assert.equal(clinicAccessTransitionInput.safeParse(invalid).success, false);
  }
  assert.equal(
    clinicAccessTransitionInput.safeParse({
      ...input,
      wasSuspended: true,
      suspended: false,
      reason: "RESOLVED",
      expectedVersion: 1,
    }).success,
    true,
  );
});

test("a confirmed transition locks the operator and clinic, then appends one version", async () => {
  const { tx, calls } = transactionHarness();
  assert.equal(await transitionClinicAccess(tx, actorId, input), "updated");
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], {
    data: {
      clinicId,
      actorUserId: actorId,
      version: 1,
      fromSuspended: false,
      toSuspended: true,
      reason: "SECURITY",
    },
    select: { id: true },
  });
});

test("missing, revoked grants and missing clinics fail without writing history", async () => {
  for (const harness of [
    transactionHarness({ grants: [] }),
    transactionHarness({ clinics: [] }),
  ]) {
    const result = await transitionClinicAccess(harness.tx, actorId, input);
    assert.notEqual(result, "updated");
    assert.equal(harness.calls.length, result === "denied" ? 1 : 2);
  }
});

test("stale versions and duplicate requested states cannot append transitions", async () => {
  for (const staleHarness of [
    transactionHarness({ latest: { version: 1, toSuspended: false } }),
    transactionHarness({ latest: { version: 1, toSuspended: true } }),
  ]) {
    assert.equal(
      await transitionClinicAccess(staleHarness.tx, actorId, input),
      "stale",
    );
    assert.equal(staleHarness.calls.length, 2);
  }
});
