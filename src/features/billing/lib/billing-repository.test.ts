import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { before, type TestContext } from "node:test";

type Repository = typeof import("@/features/billing/lib/billing-repository");
type PrismaClient = typeof import("@/lib/db/prisma").prisma;

const clinicId = "10000000-0000-4000-8000-000000000001";
const planVersionId = "20000000-0000-4000-8000-000000000001";
const localSubscriptionId = "30000000-0000-4000-8000-000000000001";
const providerSubscription = {
  id: "sub_test_recovered",
  status: "created",
  customer_id: null,
  short_url: "https://rzp.io/i/test-checkout",
  current_start: null,
  current_end: null,
  plan_id: "plan_test_123",
  notes: { local_subscription_id: localSubscriptionId },
};

let repository: Repository;
let prisma: PrismaClient;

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

  [{ prisma }, repository] = await Promise.all([
    import("@/lib/db/prisma"),
    import("@/features/billing/lib/billing-repository"),
  ]);
});

function installCheckoutMocks(
  context: TestContext,
  options: {
    checkoutTracking?: boolean;
    failFirstPersistence?: boolean;
    providerCreateStatus?: number;
    cancellationUpdateCount?: number;
    transactionUpdateCount?: number;
    planChangeReleaseCount?: number;
  } = {},
) {
  const createdAt = new Date(Date.now() - 2_000);
  let activeSubscription: {
    id: string;
    planVersionId: string;
    status: string;
    checkoutUrl: string | null;
    checkoutExpiresAt: Date;
    graceUntil: null;
    providerSubscriptionId: string | null;
    providerCheckoutAttemptedAt: Date | null;
    createdAt: Date;
  } | null = null;
  let postCount = 0;
  let listCount = 0;
  let failPersistence = options.failFirstPersistence ?? false;
  let listItems: (typeof providerSubscription)[] = [providerSubscription];
  let planChangeReleaseCount = options.planChangeReleaseCount ?? 1;
  let transactionTail: Promise<void> = Promise.resolve();
  const updateManyCalls: Array<{
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  }> = [];

  async function updateCheckoutRow(args: {
    where: Record<string, unknown>;
    data: Record<string, unknown>;
  }) {
    updateManyCalls.push(args);
    if (args.data.pendingPlanVersionId === null) {
      return { count: planChangeReleaseCount };
    }
    if (args.data.providerCheckoutAttemptedAt instanceof Date) {
      if (
        !activeSubscription ||
        activeSubscription.providerCheckoutAttemptedAt !== null
      ) {
        return { count: 0 };
      }
      activeSubscription.providerCheckoutAttemptedAt =
        args.data.providerCheckoutAttemptedAt;
      return { count: 1 };
    }
    if (args.data.status === "FAILED") {
      if (!activeSubscription) return { count: 0 };
      activeSubscription.status = "FAILED";
      return { count: 1 };
    }
    if (args.data.providerSubscriptionId) {
      if (failPersistence) {
        failPersistence = false;
        throw new Error("simulated database persistence failure");
      }
      if (!activeSubscription) return { count: 0 };
      if (args.where.OR) {
        const identity = String(args.data.providerSubscriptionId);
        const checkoutUrl = String(args.data.checkoutUrl);
        if (
          activeSubscription.providerSubscriptionId !== null &&
          (activeSubscription.providerSubscriptionId !== identity ||
            (activeSubscription.checkoutUrl !== null &&
              activeSubscription.checkoutUrl !== checkoutUrl))
        ) {
          return { count: 0 };
        }
      }
      activeSubscription.providerSubscriptionId = String(
        args.data.providerSubscriptionId,
      );
      activeSubscription.checkoutUrl = String(args.data.checkoutUrl);
      return { count: 1 };
    }
    if (args.data.status === "CANCELLED") {
      return { count: options.cancellationUpdateCount ?? 1 };
    }
    return { count: 1 };
  }

  const descriptors = [
    [prisma, "$transaction"],
    [prisma, "$queryRaw"],
    [prisma.billingPlanVersion, "findFirst"],
    [prisma.clinicSubscription, "updateMany"],
    [prisma.clinicSubscription, "findFirst"],
  ] as const;
  const originals = descriptors.map(([target, key]) => ({
    target,
    key,
    descriptor: Object.getOwnPropertyDescriptor(target, key),
  }));

  Object.defineProperty(prisma, "$queryRaw", {
    configurable: true,
    value: async () => [{ available: options.checkoutTracking ?? true }],
  });
  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async (callback: (transaction: unknown) => Promise<unknown>) => {
      let releaseTransaction!: () => void;
      const previousTransaction = transactionTail;
      transactionTail = new Promise<void>((resolve) => {
        releaseTransaction = resolve;
      });
      await previousTransaction;
      try {
        return await callback({
          $queryRaw: async () => [],
          clinicSubscription: {
            findFirst: async () =>
              activeSubscription?.status === "FAILED"
                ? null
                : activeSubscription,
            create: async () => {
              activeSubscription = {
                id: localSubscriptionId,
                planVersionId,
                status: "CHECKOUT_PENDING",
                checkoutUrl: null,
                checkoutExpiresAt: new Date(Date.now() + 86_400_000),
                graceUntil: null,
                providerSubscriptionId: null,
                providerCheckoutAttemptedAt: null,
                createdAt,
              };
              return { id: localSubscriptionId, createdAt };
            },
            updateMany: async (args: {
              where: Record<string, unknown>;
              data: Record<string, unknown>;
            }) => {
              // Checkout persistence and definitive rejection now execute
              // inside the same transaction as coupon state changes.
              if (
                args.data.providerSubscriptionId ||
                (args.data.status === "FAILED" &&
                  args.where.providerCheckoutAttemptedAt !== null)
              ) {
                return updateCheckoutRow(args);
              }
              return { count: options.transactionUpdateCount ?? 1 };
            },
          },
        });
      } finally {
        releaseTransaction();
      }
    },
  });
  Object.defineProperty(prisma.billingPlanVersion, "findFirst", {
    configurable: true,
    value: async () => ({
      id: planVersionId,
      code: "STARTER",
      version: 1,
      providerPlanId: "plan_test_123",
      totalBillingCycles: 12,
      trialDays: 0,
    }),
  });
  Object.defineProperty(prisma.clinicSubscription, "updateMany", {
    configurable: true,
    value: updateCheckoutRow,
  });

  const originalFetch = globalThis.fetch;
  const originalKeyId = process.env.RAZORPAY_KEY_ID;
  const originalKeySecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = "rzp_test_key";
  process.env.RAZORPAY_KEY_SECRET = "test_secret";
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/subscriptions?")) {
      assert.ok(init?.signal instanceof AbortSignal);
      listCount += 1;
      return new Response(JSON.stringify({ items: listItems }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (init?.method === "POST" && url.endsWith("/subscriptions")) {
      assert.ok(init.signal instanceof AbortSignal);
      assert.equal(init.signal.aborted, false);
      postCount += 1;
      const status = options.providerCreateStatus ?? 200;
      return new Response(
        JSON.stringify(status < 400 ? providerSubscription : { error: {} }),
        {
          status,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    throw new Error(`Unexpected Razorpay request: ${init?.method} ${url}`);
  };

  context.after(() => {
    for (const { target, key, descriptor } of originals) {
      if (descriptor) Object.defineProperty(target, key, descriptor);
      else Reflect.deleteProperty(target, key);
    }
    globalThis.fetch = originalFetch;
    if (originalKeyId === undefined) delete process.env.RAZORPAY_KEY_ID;
    else process.env.RAZORPAY_KEY_ID = originalKeyId;
    if (originalKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = originalKeySecret;
  });

  return {
    get postCount() {
      return postCount;
    },
    get listCount() {
      return listCount;
    },
    get reservation() {
      return activeSubscription;
    },
    get subscriptionStatus() {
      return activeSubscription?.status ?? null;
    },
    get updateManyCalls() {
      return updateManyCalls;
    },
    set planChangeReleaseCount(value: number) {
      planChangeReleaseCount = value;
    },
    set listItems(value: (typeof providerSubscription)[]) {
      listItems = value;
    },
  };
}

test("staff are denied before reading any private subscription data", async (context) => {
  installCheckoutMocks(context);
  Object.defineProperty(prisma, "$queryRaw", {
    configurable: true,
    value: async () => assert.fail("Unexpected schema lookup"),
  });
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async () => assert.fail("Unexpected portal query"),
  });
  await assert.rejects(
    repository.getClinicBillingPortalData({
      clinicId,
      userId: "staff",
      role: "STAFF",
    }),
    { name: "ClinicRoleDeniedError" },
  );
});

test("the clinic billing portal omits only the unsupported tracking column", async (context) => {
  installCheckoutMocks(context, { checkoutTracking: false });
  let queried = false;
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async ({
      where,
      select,
    }: {
      where: unknown;
      select: Record<string, unknown>;
    }) => {
      queried = true;
      assert.deepEqual(where, {
        clinicId,
        clinic: {
          memberships: {
            some: {
              userId: "owner",
              role: "OWNER",
              active: true,
              revokedAt: null,
            },
          },
        },
      });
      assert.equal(select.providerCheckoutAttemptedAt, false);
      assert.equal(select.providerSubscriptionId, true);
      assert.equal(select.trialStartedAt, true);
      const fields = (select.payments as { select: Record<string, unknown> })
        .select;
      assert.equal(fields.providerPaymentId, undefined);
      assert.equal(fields.failureCode, undefined);
      assert.equal(fields.status, true);
      return null;
    },
  });
  assert.equal(
    await repository.getClinicBillingPortalData({
      clinicId,
      userId: "owner",
      role: "OWNER",
    }),
    null,
  );
  assert.ok(queried);
});

test("a plan change reserves only after a matching, eligible provider lookup", async (context) => {
  const state = installCheckoutMocks(context);
  const periodEnd = new Date((Math.floor(Date.now() / 1000) + 86400) * 1000);
  const current = {
    id: localSubscriptionId,
    planVersionId: "old-version",
    planVersion: { providerPlanId: "plan_old" },
    providerSubscriptionId: providerSubscription.id,
    currentPeriodEnd: periodEnd,
    cancelAtPeriodEnd: false,
    pendingPlanVersionId: null,
  };
  const remote = {
    id: providerSubscription.id,
    plan_id: "plan_old",
    status: "active",
    current_end: +periodEnd / 1000,
    payment_method: "card",
    has_scheduled_changes: false,
  };
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async () => current,
  });
  const calls: string[] = [];
  let reserveCount = 1;
  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async (fn: (tx: unknown) => Promise<void>) =>
      fn({
        $queryRaw: async () => [],
        clinicSubscription: {
          updateMany: async ({
            where,
            data,
          }: {
            where: unknown;
            data: unknown;
          }) => {
            if (
              typeof data === "object" &&
              data !== null &&
              "pendingPlanVersionId" in data
            ) {
              calls.push("reserve");
              assert.deepEqual(where, {
                id: localSubscriptionId,
                clinicId,
                status: "ACTIVE",
                providerSubscriptionId: remote.id,
                planVersionId: current.planVersionId,
                currentPeriodEnd: periodEnd,
                cancelAtPeriodEnd: false,
                pendingPlanVersionId: null,
              });
              assert.deepEqual(data, {
                pendingPlanVersionId: planVersionId,
                pendingPlanChangeAt: periodEnd,
              });
              return { count: reserveCount };
            }
            assert.fail("Unexpected plan-change transaction update.");
          },
        },
      }),
  });
  const change = () =>
    repository.scheduleClinicPlanChange(clinicId, planVersionId);
  for (const override of [
    { id: "sub_other" },
    { plan_id: "plan_different" },
    { current_end: null },
    { current_end: remote.current_end + 1 },
    { status: "cancelled" },
    { payment_method: "upi" },
    { has_scheduled_changes: true },
    { has_scheduled_changes: undefined },
  ]) {
    globalThis.fetch = async (_, init) => {
      assert.equal(init?.method, "GET");
      return Response.json({ ...remote, ...override });
    };
    await assert.rejects(
      change(),
      repository.BillingPlanChangeUnavailableError,
    );
  }
  globalThis.fetch = async () => {
    throw new Error("Lookup timed out");
  };
  await assert.rejects(change(), /Lookup timed out/);
  assert.equal(calls.length, 0);

  calls.length = 0;
  globalThis.fetch = async (_, init) => {
    calls.push(String(init?.method));
    if (init?.method === "GET") return Response.json(remote);
    return Response.json({ error: "rejected" }, { status: 400 });
  };
  await assert.rejects(
    change(),
    (error) =>
      error instanceof Error &&
      error.name === "RazorpayRequestError" &&
      "ambiguous" in error &&
      error.ambiguous === false,
  );
  assert.deepEqual(calls, ["GET", "reserve", "PATCH"]);
  assert.deepEqual(state.updateManyCalls[0], {
    where: {
      id: localSubscriptionId,
      clinicId,
      status: "ACTIVE",
      providerSubscriptionId: remote.id,
      currentPeriodEnd: periodEnd,
      pendingPlanVersionId: planVersionId,
      pendingPlanChangeAt: periodEnd,
    },
    data: {
      pendingPlanVersionId: null,
      pendingPlanChangeAt: null,
    },
  });

  calls.length = 0;
  state.planChangeReleaseCount = 0;
  await assert.rejects(change(), repository.BillingCheckoutConflictError);
  assert.deepEqual(calls, ["GET", "reserve", "PATCH"]);
  assert.equal(state.updateManyCalls.length, 2);

  calls.length = 0;
  state.planChangeReleaseCount = 1;
  globalThis.fetch = async (_, init) => {
    calls.push(String(init?.method));
    if (init?.method === "GET") return Response.json(remote);
    return Response.json({ error: "provider unavailable" }, { status: 500 });
  };
  await assert.rejects(
    change(),
    (error) =>
      error instanceof Error &&
      error.name === "RazorpayRequestError" &&
      "ambiguous" in error &&
      error.ambiguous === true,
  );
  assert.deepEqual(calls, ["GET", "reserve", "PATCH"]);
  assert.equal(state.updateManyCalls.length, 2);

  calls.length = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(
      String(url),
      "https://api.razorpay.com/v1/subscriptions/" + remote.id,
    );
    calls.push(String(init?.method));
    if (init?.method === "GET") return Response.json(remote);
    assert.equal(init?.method, "PATCH");
    assert.deepEqual(JSON.parse(String(init.body)), {
      plan_id: providerSubscription.plan_id,
      schedule_change_at: "cycle_end",
      customer_notify: false,
    });
    return Response.json({ ...remote, plan_id: providerSubscription.plan_id });
  };
  // A cancellation or renewal can win while the GET is in flight.
  reserveCount = 0;
  await assert.rejects(change(), repository.BillingPlanChangeUnavailableError);
  assert.deepEqual(calls.splice(0), ["GET", "reserve"]);
  reserveCount = 1;
  assert.deepEqual(await change(), { effectiveAt: periodEnd });
  assert.deepEqual(calls, ["GET", "reserve", "PATCH"]);
});

test("an older schema cannot reserve checkout or schedule a provider change", async (context) => {
  const state = installCheckoutMocks(context, { checkoutTracking: false });
  await assert.rejects(
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId),
    repository.BillingCheckoutUnavailableError,
  );
  await assert.rejects(
    repository.scheduleClinicPlanChange(clinicId, planVersionId),
    repository.BillingPlanChangeUnavailableError,
  );
  assert.equal(state.subscriptionStatus, null);
  assert.equal(state.postCount, 0);
  assert.equal(state.listCount, 0);
});

test("reconciles provider success after local persistence fails without creating a duplicate", async (context) => {
  const state = installCheckoutMocks(context, {
    failFirstPersistence: true,
  });

  await assert.rejects(
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId),
    /simulated database persistence failure/,
  );

  const result = await repository.startClinicSubscriptionCheckout(
    clinicId,
    planVersionId,
  );

  assert.equal(result.checkoutUrl, providerSubscription.short_url);
  assert.equal(state.postCount, 1);
  assert.equal(state.listCount, 1);
});

test("allows concurrent retries without creating duplicate provider subscriptions", async (context) => {
  const state = installCheckoutMocks(context);
  const originalFetch = globalThis.fetch;
  let markProviderCreateStarted!: () => void;
  let releaseProviderResponse!: () => void;
  const providerCreateStarted = new Promise<void>((resolve) => {
    markProviderCreateStarted = resolve;
  });
  const providerResponseGate = new Promise<void>((resolve) => {
    releaseProviderResponse = resolve;
  });

  globalThis.fetch = async (input, init) => {
    if (init?.method === "POST" && String(input).endsWith("/subscriptions")) {
      const response = await originalFetch(input, init);
      state.listItems = [providerSubscription];
      markProviderCreateStarted();
      await providerResponseGate;
      return response;
    }
    return originalFetch(input, init);
  };

  const firstCheckout = repository.startClinicSubscriptionCheckout(
    clinicId,
    planVersionId,
  );
  await providerCreateStarted;
  const secondCheckout = await repository.startClinicSubscriptionCheckout(
    clinicId,
    planVersionId,
  );
  releaseProviderResponse();
  const firstResult = await firstCheckout;

  assert.equal(firstResult.checkoutUrl, providerSubscription.short_url);
  assert.equal(secondCheckout.checkoutUrl, providerSubscription.short_url);
  assert.equal(state.postCount, 1);
  assert.equal(state.listCount, 1);
});

test("a delayed provider create cannot replace a conflicting recovered checkout", async (context) => {
  const state = installCheckoutMocks(context);
  const originalFetch = globalThis.fetch;
  let markStarted!: () => void;
  let releaseResponse!: () => void;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  const recovered = {
    ...providerSubscription,
    id: "sub_conflicting_recovery",
    short_url: "https://rzp.io/i/recovered-checkout",
  };

  globalThis.fetch = async (input, init) => {
    const response = await originalFetch(input, init);
    if (init?.method === "POST" && String(input).endsWith("/subscriptions")) {
      state.listItems = [recovered];
      markStarted();
      await responseGate;
    }
    return response;
  };

  const first = repository.startClinicSubscriptionCheckout(
    clinicId,
    planVersionId,
  );
  const rejected = assert.rejects(
    first,
    repository.BillingCheckoutConflictError,
  );
  await started;
  try {
    const second = await repository.startClinicSubscriptionCheckout(
      clinicId,
      planVersionId,
    );
    assert.equal(second.checkoutUrl, recovered.short_url);
  } finally {
    releaseResponse();
  }
  await rejected;
  assert.equal(state.reservation?.providerSubscriptionId, recovered.id);
  assert.equal(state.reservation?.checkoutUrl, recovered.short_url);
  assert.equal(state.postCount, 1);
  assert.equal(state.listCount, 1);
});

test("marks a definitive provider rejection as failed", async (context) => {
  const state = installCheckoutMocks(context, { providerCreateStatus: 400 });

  await assert.rejects(
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId),
    /billing provider could not complete/i,
  );

  assert.equal(state.subscriptionStatus, "FAILED");
  assert.equal(state.postCount, 1);
  assert.equal(state.listCount, 0);
});

test("reconciles an ambiguous provider error without creating a duplicate", async (context) => {
  const state = installCheckoutMocks(context, { providerCreateStatus: 500 });

  await assert.rejects(
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId),
    /billing provider could not complete/i,
  );

  assert.equal(state.subscriptionStatus, "CHECKOUT_PENDING");
  const result = await repository.startClinicSubscriptionCheckout(
    clinicId,
    planVersionId,
  );

  assert.equal(result.checkoutUrl, providerSubscription.short_url);
  assert.equal(state.postCount, 1);
  assert.equal(state.listCount, 1);
});

test("keeps timed-out provider creates pending and reconciles them on a later retry", async (context) => {
  const state = installCheckoutMocks(context);
  const originalFetch = globalThis.fetch;
  let timedOut = false;
  globalThis.fetch = async (input, init) => {
    if (init?.method === "POST" && String(input).endsWith("/subscriptions")) {
      const response = await originalFetch(input, init);
      if (!timedOut) {
        timedOut = true;
        // Simulate Razorpay creating the subscription while the response is
        // lost.
        throw new TypeError("simulated provider timeout after create");
      }
      return response;
    }
    return originalFetch(input, init);
  };

  await assert.rejects(
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId),
    /simulated provider timeout after create/,
  );

  state.listItems = [];
  await assert.rejects(
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId),
    (error: unknown) =>
      error instanceof repository.BillingCheckoutConflictError,
  );
  assert.equal(state.postCount, 1);

  state.listItems = [providerSubscription];
  const result = await repository.startClinicSubscriptionCheckout(
    clinicId,
    planVersionId,
  );

  assert.equal(result.checkoutUrl, providerSubscription.short_url);
  assert.equal(state.postCount, 1);
  assert.equal(state.listCount, 2);
});

test("requests immediate cancellation for unpaid provider trials and requires confirmation", async (context) => {
  installCheckoutMocks(context);
  const trialEndsAt = new Date(Date.now() + 7 * 86_400_000);
  const subscription = {
    id: localSubscriptionId,
    providerSubscriptionId: providerSubscription.id,
    status: "TRIALING",
    trialEndsAt,
    payments: [],
  };
  const delegate = prisma.clinicSubscription;
  const original = Object.getOwnPropertyDescriptor(delegate, "findFirst");
  Object.defineProperty(delegate, "findFirst", {
    configurable: true,
    value: async () => subscription,
  });
  context.after(() => {
    if (original) Object.defineProperty(delegate, "findFirst", original);
    else Reflect.deleteProperty(delegate, "findFirst");
  });

  let providerStatus = "authenticated";
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    assert.equal(
      String(input),
      `https://api.razorpay.com/v1/subscriptions/${providerSubscription.id}/cancel`,
    );
    assert.equal(init?.method, "POST");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      cancel_at_cycle_end: false,
    });
    calls++;
    return Response.json({
      id: providerSubscription.id,
      status: providerStatus,
      current_end: null,
    });
  };
  await assert.rejects(
    repository.cancelClinicSubscriptionAtPeriodEnd(clinicId),
    repository.BillingCheckoutConflictError,
  );
  providerStatus = "cancelled";
  assert.equal(
    await repository.cancelClinicSubscriptionAtPeriodEnd(clinicId),
    "cancelled",
  );
  assert.equal(calls, 2);
});

test("paid cancellation requires a persisted local schedule", async (context) => {
  installCheckoutMocks(context);
  const currentPeriodEnd = new Date(
    (Math.floor(Date.now() / 1000) + 86_400) * 1000,
  );
  const subscription = {
    id: localSubscriptionId,
    providerSubscriptionId: providerSubscription.id,
    status: "ACTIVE",
    trialEndsAt: null,
    currentPeriodEnd,
    payments: [{ id: "successful-payment" }],
  };
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async () => subscription,
  });
  globalThis.fetch = async (input, init) => {
    assert.equal(
      String(input),
      `https://api.razorpay.com/v1/subscriptions/${providerSubscription.id}/cancel`,
    );
    assert.deepEqual(JSON.parse(String(init?.body)), {
      cancel_at_cycle_end: true,
    });
    return Response.json({
      id: providerSubscription.id,
      status: "active",
      current_end: Math.floor(+currentPeriodEnd / 1000),
      has_scheduled_changes: true,
      schedule_change_at: "cycle_end",
      change_scheduled_at: Math.floor(+currentPeriodEnd / 1000),
    });
  };

  assert.equal(
    await repository.cancelClinicSubscriptionAtPeriodEnd(clinicId),
    "scheduled",
  );
});

test("paid cancellation requires explicit provider schedule confirmation", async (context) => {
  installCheckoutMocks(context);
  const currentPeriodEnd = new Date(
    (Math.floor(Date.now() / 1000) + 86_400) * 1000,
  );
  const subscription = {
    id: localSubscriptionId,
    providerSubscriptionId: providerSubscription.id,
    status: "ACTIVE",
    trialEndsAt: null,
    currentPeriodEnd,
    payments: [{ id: "successful-payment" }],
  };
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async () => subscription,
  });
  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async () => assert.fail("Unconfirmed cancellation was persisted."),
  });
  globalThis.fetch = async () =>
    Response.json({
      id: providerSubscription.id,
      status: "active",
      current_end: Math.floor(+currentPeriodEnd / 1000),
    });

  await assert.rejects(
    repository.cancelClinicSubscriptionAtPeriodEnd(clinicId),
    repository.BillingCheckoutConflictError,
  );
});

test("period-end cancellation does not revoke access on an early cancelled response", async (context) => {
  installCheckoutMocks(context);
  const currentPeriodEnd = new Date(
    (Math.floor(Date.now() / 1000) + 86_400) * 1000,
  );
  const subscription = {
    id: localSubscriptionId,
    providerSubscriptionId: providerSubscription.id,
    status: "ACTIVE",
    trialEndsAt: null,
    currentPeriodEnd,
    payments: [{ id: "successful-payment" }],
  };
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async () => subscription,
  });
  globalThis.fetch = async () =>
    Response.json({
      id: providerSubscription.id,
      status: "cancelled",
      current_end: Math.floor(+currentPeriodEnd / 1000),
    });

  await assert.rejects(
    repository.cancelClinicSubscriptionAtPeriodEnd(clinicId),
    repository.BillingCheckoutConflictError,
  );
});

test("paid cancellation conflicts when provider cancellation cannot be persisted", async (context) => {
  installCheckoutMocks(context, { cancellationUpdateCount: 0 });
  const currentPeriodEnd = new Date(
    (Math.floor(Date.now() / 1000) - 3_600) * 1000,
  );
  const subscription = {
    id: localSubscriptionId,
    providerSubscriptionId: providerSubscription.id,
    status: "ACTIVE",
    trialEndsAt: null,
    currentPeriodEnd,
    payments: [{ id: "successful-payment" }],
  };
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async () => subscription,
  });
  globalThis.fetch = async () =>
    Response.json({
      id: providerSubscription.id,
      status: "cancelled",
      current_end: Math.floor(+currentPeriodEnd / 1000),
    });

  await assert.rejects(
    repository.cancelClinicSubscriptionAtPeriodEnd(clinicId),
    repository.BillingCheckoutConflictError,
  );
});

test("paid cancellation does not report a scheduled state when local writes conflict", async (context) => {
  installCheckoutMocks(context, { transactionUpdateCount: 0 });
  const subscription = {
    id: localSubscriptionId,
    providerSubscriptionId: providerSubscription.id,
    status: "ACTIVE",
    trialEndsAt: null,
    currentPeriodEnd: new Date((Math.floor(Date.now() / 1000) + 86_400) * 1000),
    payments: [{ id: "successful-payment" }],
  };
  Object.defineProperty(prisma.clinicSubscription, "findFirst", {
    configurable: true,
    value: async () => subscription,
  });
  globalThis.fetch = async () =>
    Response.json({
      id: providerSubscription.id,
      status: "active",
      current_end: Math.floor(+subscription.currentPeriodEnd / 1000),
      has_scheduled_changes: true,
      schedule_change_at: "cycle_end",
      change_scheduled_at: Math.floor(+subscription.currentPeriodEnd / 1000),
    });

  await assert.rejects(
    repository.cancelClinicSubscriptionAtPeriodEnd(clinicId),
    repository.BillingCheckoutConflictError,
  );
});

test("delayed trial checkout preserves at least seven days after the authorization deadline", async (context) => {
  installCheckoutMocks(context);
  const { createRazorpaySubscription, findRazorpaySubscriptionByLocalId } =
    await import("@/features/billing/lib/razorpay-client");
  const expiry = Math.ceil(Date.now() / 1000) + 900;
  const start = expiry + 7 * 86400;
  const input = {
    planId: "plan_test_123",
    totalBillingCycles: 12,
    trialEndsAt: new Date(start * 1000),
    checkoutExpiresAt: new Date(expiry * 1000),
    localSubscriptionId,
    clinicId,
    planCode: "STARTER_MONTHLY",
    planVersion: 1,
  };
  const expected = {
    ...providerSubscription,
    start_at: start,
    expire_by: expiry,
    charge_at: start,
  };
  let response = expected;
  let requests = 0;
  globalThis.fetch = async (url, init) => {
    requests++;
    if (init?.method === "POST") {
      assert.ok(String(url).endsWith("/subscriptions"));
      const payload = JSON.parse(String(init.body));
      assert.equal(payload.start_at, start);
      assert.equal(payload.expire_by, expiry);
      assert.equal(payload.addons, undefined);
      return Response.json(response);
    }
    assert.ok(String(url).includes("/subscriptions?"));
    return Response.json({ items: [response] });
  };
  await assert.rejects(
    createRazorpaySubscription({ ...input, checkoutExpiresAt: undefined }),
    /trial schedule is invalid/,
  );
  await assert.rejects(
    createRazorpaySubscription({
      ...input,
      trialEndsAt: new Date((start - 1) * 1000),
    }),
    /trial schedule is invalid/,
  );
  assert.equal(requests, 0);
  assert.equal(
    (await createRazorpaySubscription(input)).checkoutUrl,
    providerSubscription.short_url,
  );
  const recovery = { ...input, createdAt: new Date() };
  assert.equal(
    (await findRazorpaySubscriptionByLocalId(recovery))?.providerSubscriptionId,
    providerSubscription.id,
  );
  response = { ...expected, start_at: start - 60 };
  await assert.rejects(
    createRazorpaySubscription(input),
    /did not confirm the requested trial schedule/,
  );
  await assert.rejects(
    findRazorpaySubscriptionByLocalId(recovery),
    /did not confirm the requested trial schedule/,
  );
  response = { ...expected, charge_at: start - 60 };
  await assert.rejects(
    findRazorpaySubscriptionByLocalId(recovery),
    /did not confirm the requested trial schedule/,
  );
});

test("provider confirmation uses an uncached bounded GET for one subscription", async (context) => {
  installCheckoutMocks(context);
  const { fetchRazorpaySubscription } = await import("./razorpay-client");
  let requests = 0;
  globalThis.fetch = async (input, init) => {
    requests++;
    assert.equal(
      String(input),
      "https://api.razorpay.com/v1/subscriptions/sub_Test1",
    );
    assert.equal(init?.method, "GET");
    assert.equal(init?.cache, "no-store");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    assert.ok(new Headers(init?.headers).has("Authorization"));
    return Response.json({ status: "authenticated" });
  };
  for (const invalid of [
    "",
    "sub_",
    "sub_other/../plans",
    "sub_x?redirect=1",
  ]) {
    await assert.rejects(fetchRazorpaySubscription(invalid));
  }
  assert.deepEqual(await fetchRazorpaySubscription("sub_Test1"), {
    status: "authenticated",
  });
  assert.equal(requests, 1);
});

test("a linked or attempted checkout cannot be reused or replaced at expiry", async (context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-12T01:00:00Z"),
  });
  const state = installCheckoutMocks(context);
  const start = () =>
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId);
  await start();
  assert.ok(state.reservation);
  const row = state.reservation;
  context.mock.timers.setTime(+row.checkoutExpiresAt - 1);
  assert.equal((await start()).checkoutUrl, providerSubscription.short_url);
  context.mock.timers.setTime(+row.checkoutExpiresAt);
  await assert.rejects(start(), repository.BillingCheckoutConflictError);
  row.checkoutUrl = null;
  row.providerCheckoutAttemptedAt = null;
  await assert.rejects(start(), repository.BillingCheckoutConflictError);
  row.providerSubscriptionId = null;
  row.providerCheckoutAttemptedAt = row.createdAt;
  await assert.rejects(start(), repository.BillingCheckoutConflictError);
  assert.equal(state.postCount, 1);
  assert.equal(state.listCount, 0);
  assert.equal(state.subscriptionStatus, "CHECKOUT_PENDING");
});

test("a late create response preserves the reference but cannot expose a stale link", async (context) => {
  context.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-12T01:00:00Z"),
  });
  const state = installCheckoutMocks(context);
  const mock = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const response = await mock(input, init);
    assert.ok(state.reservation);
    context.mock.timers.setTime(+state.reservation.checkoutExpiresAt + 1);
    return response;
  };
  await assert.rejects(
    repository.startClinicSubscriptionCheckout(clinicId, planVersionId),
    repository.BillingCheckoutConflictError,
  );
  assert.equal(
    state.reservation?.providerSubscriptionId,
    providerSubscription.id,
  );
  assert.equal(state.postCount, 1);
});

test("Test Mode plan verification only reads one validated plan and rejects live keys", async (context) => {
  installCheckoutMocks(context);
  const { fetchRazorpayTestPlan } = await import("./razorpay-client");
  let count = 0;
  globalThis.fetch = async (input, init) => {
    count++;
    assert.equal(String(input), "https://api.razorpay.com/v1/plans/plan_123");
    assert.equal(init?.method, "GET");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    return Response.json({ id: "plan_123" });
  };
  await assert.rejects(fetchRazorpayTestPlan("plan_123/../orders"));
  await assert.rejects(fetchRazorpayTestPlan("plan_123?redirect=1"));
  assert.deepEqual(await fetchRazorpayTestPlan("plan_123"), { id: "plan_123" });
  process.env.RAZORPAY_KEY_ID = "rzp_live_fixture";
  await assert.rejects(fetchRazorpayTestPlan("plan_123"));
  assert.equal(count, 1);
});

test("standard checkout rejects an unexpected provider coupon on create or recovery", async (context) => {
  installCheckoutMocks(context);
  const { createRazorpaySubscription, findRazorpaySubscriptionByLocalId } =
    await import("./razorpay-client");
  const response = { ...providerSubscription, offer_id: "offer_unexpected" };
  globalThis.fetch = async (_, init) =>
    Response.json(init?.method === "POST" ? response : { items: [response] });
  const input = {
    planId: providerSubscription.plan_id,
    totalBillingCycles: 12,
    trialEndsAt: null,
    localSubscriptionId,
    clinicId,
    planCode: "STARTER_MONTHLY",
    planVersion: 1,
  };
  await assert.rejects(
    createRazorpaySubscription(input),
    /did not confirm the requested discount offer/,
  );
  await assert.rejects(
    findRazorpaySubscriptionByLocalId({ ...input, createdAt: new Date() }),
    /offer does not match/,
  );
});

test("clinic activation uses one owner claim, preserves existing plans and starts exactly 168 hours without checkout", async () => {
  const ownerId = "10000000-0000-4000-8000-000000000007";
  let activeOwner = false;
  let existing = true;
  let claimed = false;
  const subscriptions: {
    status: string;
    clinicId: string;
    trialStartedAt: Date;
    trialEndsAt: Date;
  }[] = [];
  const tx = {
    $queryRaw: async () => [],
    clinicMembership: {
      findFirst: async ({ where }: { where: unknown }) => {
        assert.deepEqual(where, {
          clinicId,
          userId: ownerId,
          role: "OWNER",
          active: true,
          revokedAt: null,
        });
        return activeOwner ? { id: "member" } : null;
      },
    },
    clinicSubscription: {
      findFirst: async () => (existing ? { id: "paid" } : null),
      create: async ({ data }: { data: (typeof subscriptions)[number] }) =>
        subscriptions.push(data),
    },
    billingTrialClaim: {
      createMany: async (input: unknown) => {
        assert.deepEqual(input, {
          data: [{ ownerId, clinicId }],
          skipDuplicates: true,
        });
        if (claimed) return { count: 0 };
        claimed = true;
        return { count: 1 };
      },
    },
    billingPlanVersion: { findFirst: async () => ({ id: planVersionId }) },
  } as unknown as Parameters<Repository["startClinicTrialInTransaction"]>[0];
  const start = () =>
    repository.startClinicTrialInTransaction(
      tx,
      ownerId,
      clinicId,
      "STARTER_MONTHLY",
    );
  await assert.rejects(start, repository.BillingTrialUnavailableError);
  activeOwner = true;
  await assert.rejects(start, repository.BillingTrialUnavailableError);
  assert.equal(claimed, false);
  existing = false;
  const results = await Promise.allSettled([start(), start()]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(start, repository.BillingTrialUnavailableError);
  assert.equal(subscriptions.length, 1);
  const activation = subscriptions[0];
  assert.equal(activation.status, "TRIALING");
  assert.equal(activation.clinicId, clinicId);
  assert.equal(
    +activation.trialEndsAt - +activation.trialStartedAt,
    168 * 3600000,
  );
  assert.equal("providerSubscriptionId" in activation, false);
});
