import assert from "node:assert/strict";
import test from "node:test";
import { canReadPatientArchive } from "./record-portability";
import { TRIAL_DURATION } from "./trial-window";
const owner = { userId: "owner", clinicId: "a", role: "OWNER" as const };
const start = new Date("2026-04-01T02:00:00Z");
const end = new Date(+start + TRIAL_DURATION);
const trial = {
  trialStartedAt: start,
  trialEndsAt: end,
  providerSubscriptionId: null,
};

test("patient portability checks tenant and role and never accepts a pending checkout alone", async () => {
  for (const previous of [
    null,
    trial,
    { ...trial, trialEndsAt: new Date(+end - 1) },
    { ...trial, providerSubscriptionId: "pending" },
  ]) {
    let calls = 0;
    const db = {
      $queryRaw: async () => [{ available: true }],
      clinicSubscription: {
        findFirst: async ({ where }: { where: { clinicId: string } }) => {
          assert.equal(where.clinicId, owner.clinicId);
          return ++calls === 1 ? { status: "CHECKOUT_PENDING" } : previous;
        },
      },
    } as unknown as Parameters<typeof canReadPatientArchive>[0];
    assert.equal(
      await canReadPatientArchive(db, { ...owner, role: "STAFF" }, end),
      false,
    );
    assert.equal(calls, 0);
    assert.equal(
      await canReadPatientArchive(db, owner, end),
      previous === trial,
    );
    assert.equal(calls, 2);
  }
});
