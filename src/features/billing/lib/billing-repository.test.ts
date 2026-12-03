import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import test, { before, type TestContext } from "node:test";

type Repository =
  typeof import("@/features/billing/lib/billing-repository");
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
  options: { failFirstPersistence?: boolean } = {},
) {
  const createdAt = new Date(Date.now() - 2_000);
  let activeSubscription:
    | {
        id: string;
        planVersionId: string;
        status: string;
        checkoutUrl: string | null;
        checkoutExpiresAt: Date;
        graceUntil: null;
        providerSubscriptionId: string | null;
        providerCheckoutAttemptedAt: Date | null;
        createdAt: Date;
      }
    | null = null;
  let postCount = 0;
  let listCount = 0;
  let failPersistence = options.failFirstPersistence ?? false;
  let listItems: typeof providerSubscription[] = [providerSubscription];

  const descriptors = [
    [prisma, "$transaction"],
    [prisma.billingPlanVersion, "findFirst"],
    [prisma.clinicSubscription, "updateMany"],
  ] as const;
  const originals = descriptors.map(([target, key]) => ({
    target,
    key,
    descriptor: Object.getOwnPropertyDescriptor(target, key),
  }));

  Object.defineProperty(prisma, "$transaction", {
    configurable: true,
    value: async (callback: (transaction: unknown) => Promise<unknown>) =>
      callback({
        $queryRaw: async () => [],
        clinicSubscription: {
          findFirst: async () => activeSubscription,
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
          updateMany: async () => ({ count: 1 }),
        },
      }),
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
    value: async (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => {
      if (args.data.providerCheckoutAttemptedAt instanceof Date) {
        if (!activeSubscription) return { count: 0 };
        activeSubscription.providerCheckoutAttemptedAt =
          args.data.providerCheckoutAttemptedAt;
        return { count: 1 };
      }
      if (args.data.providerSubscriptionId) {
        if (failPersistence) {
          failPersistence = false;
          throw new Error("simulated database persistence failure");
        }
        if (!activeSubscription) return { count: 0 };
        activeSubscription.providerSubscriptionId =
          String(args.data.providerSubscriptionId);
        activeSubscription.checkoutUrl = String(args.data.checkoutUrl);
        return { count: 1 };
      }
      return { count: 1 };
    },
  });

  const originalFetch = globalThis.fetch;
  const originalKeyId = process.env.RAZORPAY_KEY_ID;
  const originalKeySecret = process.env.RAZORPAY_KEY_SECRET;
  process.env.RAZORPAY_KEY_ID = "rzp_test_key";
  process.env.RAZORPAY_KEY_SECRET = "test_secret";
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/subscriptions?")) {
      listCount += 1;
      return new Response(
        JSON.stringify({ items: listItems }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (init?.method === "POST" && url.endsWith("/subscriptions")) {
      postCount += 1;
      return new Response(
        JSON.stringify(providerSubscription),
        { status: 200, headers: { "Content-Type": "application/json" } },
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
    if (originalKeySecret === undefined)
      delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = originalKeySecret;
  });

  return {
    get postCount() {
      return postCount;
    },
    get listCount() {
      return listCount;
    },
    set listItems(value: typeof providerSubscription[]) {
      listItems = value;
    },
  };
}

test(
  "reconciles provider success after local persistence fails without creating a duplicate",
  async (context) => {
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
  },
);

test(
  "keeps timed-out provider creates pending and reconciles them on a later retry",
  async (context) => {
    const state = installCheckoutMocks(context);
    const originalFetch = globalThis.fetch;
    let timedOut = false;
    globalThis.fetch = async (input, init) => {
      if (
        init?.method === "POST" &&
        String(input).endsWith("/subscriptions")
      ) {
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
  },
);
