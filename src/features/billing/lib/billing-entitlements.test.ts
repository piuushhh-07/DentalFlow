import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { before } from "node:test";
import type { Prisma } from "@prisma/client";

type BillingEntitlements =
  typeof import("@/features/billing/lib/billing-entitlements");

let billingEntitlements: BillingEntitlements;

before(async () => {
  type RegisterHooks = (hooks: {
    resolve: (
      specifier: string,
      context: object,
      nextResolve: (
        specifier: string,
        context: object,
      ) => { url: string; shortCircuit?: boolean },
    ) => { url: string; shortCircuit?: boolean };
  }) => () => void;
  const { registerHooks } = (await import("node:module")) as unknown as {
    registerHooks: RegisterHooks;
  };
  const serverOnlyStub = pathToFileURL(
    resolve("node_modules/next/dist/compiled/server-only/empty.js"),
  ).href;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "server-only") {
        return { url: serverOnlyStub, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
  });

  billingEntitlements =
    await import("@/features/billing/lib/billing-entitlements");
});

function createTransaction(input: {
  branchCount: number;
  maxBranches?: number | null;
  multiBranchManagement?: boolean;
}) {
  let countCalls = 0;
  const transaction = {
    $queryRaw: async () => [{ available: true }],
    clinicSubscription: {
      findFirst: async () => ({
        status: "ACTIVE",
        currentPeriodEnd: null,
        trialEndsAt: null,
        trialStartedAt: null,
        providerSubscriptionId: null,
        checkoutExpiresAt: null,
        providerCheckoutAttemptedAt: null,
        payments: [],
        graceUntil: null,
        planVersion: {
          entitlements: {
            ...(input.maxBranches === undefined
              ? {}
              : { maxBranches: input.maxBranches }),
            features: {
              multiBranchManagement: input.multiBranchManagement ?? false,
            },
          },
        },
      }),
    },
    clinic: {
      count: async ({ where }: { where: { clinicGroupId: string } }) => {
        assert.equal(
          where.clinicGroupId,
          "40000000-0000-4000-8000-000000000001",
        );
        countCalls++;
        return input.branchCount;
      },
    },
  };

  return {
    transaction: transaction as unknown as Prisma.TransactionClient,
    get countCalls() {
      return countCalls;
    },
  };
}

test("branch capacity allows additions below the plan limit and rejects the limit", async () => {
  const belowLimit = createTransaction({
    branchCount: 1,
    maxBranches: 2,
    multiBranchManagement: true,
  });
  await billingEntitlements.assertBranchCapacity(
    belowLimit.transaction,
    "10000000-0000-4000-8000-000000000001",
    "40000000-0000-4000-8000-000000000001",
  );
  assert.equal(belowLimit.countCalls, 1);

  const atLimit = createTransaction({
    branchCount: 1,
    maxBranches: 1,
    multiBranchManagement: true,
  });
  await assert.rejects(
    billingEntitlements.assertBranchCapacity(
      atLimit.transaction,
      "10000000-0000-4000-8000-000000000001",
      "40000000-0000-4000-8000-000000000001",
    ),
    (error: unknown) =>
      error instanceof billingEntitlements.BillingLimitReachedError &&
      error.limit === "branches",
  );
});

test("branch creation is rejected when the plan excludes multi-branch management", async () => {
  const transaction = createTransaction({
    branchCount: 1,
    maxBranches: 3,
  });
  await assert.rejects(
    billingEntitlements.assertBranchCapacity(
      transaction.transaction,
      "10000000-0000-4000-8000-000000000001",
      "40000000-0000-4000-8000-000000000001",
    ),
    (error: unknown) =>
      error instanceof billingEntitlements.BillingFeatureUnavailableError &&
      error.feature === "multiBranchManagement",
  );
  assert.equal(transaction.countCalls, 0);
});

test("unlimited branch entitlements skip the group count", async () => {
  const transaction = createTransaction({
    branchCount: 10,
    maxBranches: null,
    multiBranchManagement: true,
  });
  await billingEntitlements.assertBranchCapacity(
    transaction.transaction,
    "10000000-0000-4000-8000-000000000001",
    "40000000-0000-4000-8000-000000000001",
  );
  assert.equal(transaction.countCalls, 0);
});
