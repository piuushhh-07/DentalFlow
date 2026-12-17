import "server-only";

import { z } from "zod";

import { isRazorpayCheckoutUrl } from "@/features/billing/lib/razorpay-signature";
import { TRIAL_DURATION } from "./trial-window";
import { findRazorpaySubscriptionOffer } from "./razorpay-offer";

export class RazorpayRequestError extends Error {
  constructor(
    readonly status: number,
    readonly ambiguous: boolean,
  ) {
    super("The billing provider could not complete this request.");
    this.name = "RazorpayRequestError";
  }
}

const razorpaySubscriptionResponseSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  customer_id: z.string().nullable().optional(),
  plan_id: z.string().optional(),
  offer_id: z.string().nullable().optional(),
  start_at: z.number().int().nullable().optional(),
  expire_by: z.number().int().nullable().optional(),
  charge_at: z.number().int().nullable().optional(),
  short_url: z.string().url().nullable().optional(),
  current_start: z.number().int().nullable().optional(),
  current_end: z.number().int().nullable().optional(),
});

const razorpayCancelResponseSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  current_start: z.number().int().nullable().optional(),
  current_end: z.number().int().nullable().optional(),
  has_scheduled_changes: z.boolean().optional(),
  schedule_change_at: z.enum(["now", "cycle_end"]).optional(),
  change_scheduled_at: z.number().int().nullable().optional(),
});

function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new Error("Razorpay API credentials are not configured.");
  }

  return { keyId, keySecret };
}

async function razorpayRequest(
  path: string,
  method: "GET" | "POST" | "PATCH",
  body?: Record<string, unknown>,
): Promise<unknown> {
  const { keyId, keySecret } = getRazorpayCredentials();
  const credentials = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Basic ${credentials}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    cache: "no-store",
    redirect: "error",
    // Mutation timeouts are ambiguous: existing callers must retain the
    // reservation rather than treating a lost response as a rejection.
    signal: AbortSignal.timeout(method === "GET" ? 10_000 : 20_000),
  });

  if (!response.ok) {
    console.error("Razorpay API request failed", {
      operation: path.split(/[/?]/)[0],
      status: response.status,
    });
    const ambiguous =
      response.status >= 500 || [408, 409, 429].includes(response.status);
    throw new RazorpayRequestError(response.status, ambiguous);
  }

  return response.json();
}

export async function fetchRazorpayTestPlan(planId: string) {
  if (
    !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ||
    !/^plan_[A-Za-z0-9]+$/.test(planId)
  ) {
    throw new Error("Invalid Test Mode plan reference.");
  }
  return razorpayRequest("plans/" + planId, "GET");
}

export async function fetchRazorpayTestOffer(offerId: string) {
  if (
    !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ||
    !/^offer_[A-Za-z0-9]+$/.test(offerId)
  ) {
    throw new Error("Invalid Test Mode offer reference.");
  }
  const query = new URLSearchParams({
    status: "active",
    count: "100",
    skip: "0",
  });
  const result = await razorpayRequest(`offers?${query.toString()}`, "GET");
  const verified = findRazorpaySubscriptionOffer(result, offerId);
  if (!verified) {
    throw new Error(
      "The provider offer is missing, expired, capped, or its one-time percentage terms could not be verified.",
    );
  }
  return verified;
}

export async function fetchRazorpayTestPayment(paymentId: string) {
  if (
    !process.env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") ||
    !/^pay_[A-Za-z0-9]+$/.test(paymentId)
  ) {
    throw new Error("Invalid Test Mode payment reference.");
  }
  return razorpayRequest("payments/" + paymentId, "GET");
}

export async function fetchRazorpaySubscription(providerId: string) {
  if (!/^sub_[A-Za-z0-9]+$/.test(providerId)) {
    throw new Error("Invalid subscription reference.");
  }
  return razorpayRequest("subscriptions/" + providerId, "GET");
}

type TrialSchedule = {
  trialEndsAt?: Date | null;
  checkoutExpiresAt?: Date | null;
};

function trialScheduleSeconds(input: TrialSchedule) {
  if (!input.trialEndsAt) return null;
  const start = input.trialEndsAt.getTime();
  const expiry = input.checkoutExpiresAt?.getTime();
  if (
    expiry === undefined ||
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(expiry) ||
    start % 1000 !== 0 ||
    expiry % 1000 !== 0 ||
    start - expiry < TRIAL_DURATION
  ) {
    throw new Error("The provider trial schedule is invalid.");
  }
  return { start_at: start / 1000, expire_by: expiry / 1000 };
}

function verifyTrialSchedule(
  subscription: z.infer<typeof razorpaySubscriptionResponseSchema>,
  planId: string,
  schedule: ReturnType<typeof trialScheduleSeconds>,
) {
  if (
    schedule &&
    (subscription.plan_id !== planId ||
      subscription.start_at !== schedule.start_at ||
      subscription.expire_by !== schedule.expire_by ||
      (subscription.charge_at != null &&
        subscription.charge_at !== schedule.start_at))
  ) {
    throw new Error(
      "The provider did not confirm the requested trial schedule.",
    );
  }
}

export async function createRazorpaySubscription(input: {
  planId: string;
  totalBillingCycles: number;
  trialEndsAt: Date | null;
  checkoutExpiresAt?: Date | null;
  localSubscriptionId: string;
  clinicId: string;
  planCode: string;
  planVersion: number;
  offerId?: string;
}) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const schedule = trialScheduleSeconds(input);
  if (schedule && schedule.expire_by <= nowSeconds) {
    throw new Error("The trial authorization window has expired.");
  }
  const payload = {
    plan_id: input.planId,
    total_count: input.totalBillingCycles,
    quantity: 1,
    ...(input.offerId ? { offer_id: input.offerId } : {}),
    customer_notify: false,
    ...(schedule ?? { expire_by: nowSeconds + 24 * 60 * 60 }),
    notes: {
      clinic_id: input.clinicId,
      local_subscription_id: input.localSubscriptionId,
      plan_code: input.planCode,
      plan_version: String(input.planVersion),
    },
  };

  const result = razorpaySubscriptionResponseSchema.safeParse(
    await razorpayRequest("subscriptions", "POST", payload),
  );
  if (!result.success) {
    throw new Error("The billing provider returned an invalid subscription.");
  }
  if ((result.data.offer_id ?? undefined) !== input.offerId) {
    throw new Error(
      "The provider did not confirm the requested discount offer.",
    );
  }

  verifyTrialSchedule(result.data, input.planId, schedule);
  const checkoutUrl = result.data.short_url;
  if (!checkoutUrl || !isRazorpayCheckoutUrl(checkoutUrl)) {
    throw new Error(
      "The billing provider did not return a valid checkout link.",
    );
  }

  return {
    providerSubscriptionId: result.data.id,
    providerCustomerId: result.data.customer_id ?? null,
    checkoutUrl,
    providerStatus: result.data.status,
    currentPeriodStart: epochDate(result.data.current_start),
    currentPeriodEnd: epochDate(result.data.current_end),
  };
}

const razorpaySubscriptionListSchema = z.object({
  items: z.array(
    razorpaySubscriptionResponseSchema.extend({
      plan_id: z.string().min(1),
      notes: z.record(z.string(), z.string()).optional(),
    }),
  ),
});

function mapRazorpaySubscription(
  subscription: z.infer<typeof razorpaySubscriptionResponseSchema>,
) {
  const checkoutUrl = subscription.short_url;
  if (!checkoutUrl || !isRazorpayCheckoutUrl(checkoutUrl)) {
    throw new Error(
      "The billing provider did not return a valid checkout link.",
    );
  }

  return {
    providerSubscriptionId: subscription.id,
    providerCustomerId: subscription.customer_id ?? null,
    checkoutUrl,
    providerStatus: subscription.status,
    currentPeriodStart: epochDate(subscription.current_start),
    currentPeriodEnd: epochDate(subscription.current_end),
  };
}

/**
 * Recover a subscription created for a local checkout whose create response or
 * local persistence was lost. Razorpay has no idempotency key for this create
 * operation, so the local subscription ID in provider notes is the correlation
 * key. A missing match is not proof that a timed-out create failed.
 */
export async function findRazorpaySubscriptionByLocalId(input: {
  localSubscriptionId: string;
  planId: string;
  createdAt: Date;
  offerId?: string;
  trialEndsAt?: Date | null;
  checkoutExpiresAt?: Date | null;
}) {
  const schedule = trialScheduleSeconds(input);
  const from = Math.max(0, Math.floor(input.createdAt.getTime() / 1000) - 60);
  const to = Math.floor(Date.now() / 1000);
  const matches: z.infer<typeof razorpaySubscriptionListSchema>["items"] = [];

  for (let skip = 0; skip <= 900; skip += 100) {
    const query = new URLSearchParams({
      plan_id: input.planId,
      from: String(from),
      to: String(to),
      count: "100",
      skip: String(skip),
    });
    const parsed = razorpaySubscriptionListSchema.safeParse(
      await razorpayRequest(`subscriptions?${query.toString()}`, "GET"),
    );
    if (!parsed.success) {
      throw new Error(
        "The billing provider returned an invalid subscription list.",
      );
    }

    matches.push(
      ...parsed.data.items.filter(
        (subscription) =>
          subscription.notes?.local_subscription_id ===
          input.localSubscriptionId,
      ),
    );

    if (parsed.data.items.length < 100) break;
    if (skip === 900) {
      throw new Error(
        "The provider subscription search reached its safety limit.",
      );
    }
  }

  if (matches.length > 1) {
    throw new Error(
      "Multiple provider subscriptions match this local checkout; manual reconciliation is required.",
    );
  }
  if (matches.length === 0) return null;

  const match = matches[0];
  if (match.plan_id !== input.planId) {
    throw new Error(
      "The provider subscription plan does not match this checkout.",
    );
  }
  if ((match.offer_id ?? undefined) !== input.offerId) {
    throw new Error(
      "The provider subscription offer does not match this checkout.",
    );
  }
  verifyTrialSchedule(match, input.planId, schedule);
  return mapRazorpaySubscription(match);
}

export async function cancelRazorpaySubscription(
  providerSubscriptionId: string,
  cancelAtCycleEnd: boolean,
  expectedPeriodEnd?: Date | null,
) {
  const result = razorpayCancelResponseSchema.safeParse(
    await razorpayRequest(
      `subscriptions/${encodeURIComponent(providerSubscriptionId)}/cancel`,
      "POST",
      { cancel_at_cycle_end: cancelAtCycleEnd },
    ),
  );
  if (!result.success || result.data.id !== providerSubscriptionId) {
    throw new Error("The billing provider returned an invalid cancellation.");
  }

  const currentPeriodEnd = epochDate(result.data.current_end);
  const expectedPeriodEndSeconds =
    expectedPeriodEnd && Number.isFinite(expectedPeriodEnd.getTime())
      ? Math.floor(expectedPeriodEnd.getTime() / 1000)
      : null;
  const canScheduleCancellation = ["active", "pending", "halted"].includes(
    result.data.status,
  );
  const status =
    !cancelAtCycleEnd && result.data.status === "cancelled"
      ? "cancelled"
      : cancelAtCycleEnd && result.data.status === "cancelled"
        ? expectedPeriodEndSeconds !== null &&
          expectedPeriodEndSeconds <= Math.floor(Date.now() / 1000) &&
          result.data.current_end === expectedPeriodEndSeconds
          ? "cancelled"
          : "unconfirmed"
        : cancelAtCycleEnd &&
            canScheduleCancellation &&
            expectedPeriodEndSeconds !== null &&
            result.data.has_scheduled_changes === true &&
            result.data.schedule_change_at === "cycle_end" &&
            result.data.change_scheduled_at === expectedPeriodEndSeconds &&
            result.data.current_end === expectedPeriodEndSeconds
          ? "scheduled"
          : "unconfirmed";

  return {
    status,
    currentPeriodStart: epochDate(result.data.current_start),
    currentPeriodEnd,
  };
}

const razorpaySubscriptionUpdateSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  plan_id: z.string().min(1),
  payment_method: z.string().nullable().optional(),
  current_start: z.number().int().nullable().optional(),
  current_end: z.number().int().nullable().optional(),
});

export async function canScheduleRazorpayPlanChange(input: {
  providerSubscriptionId: string;
  currentPlanId: string;
  currentPeriodEnd: Date;
}) {
  const fetched = razorpaySubscriptionUpdateSchema
    .extend({
      has_scheduled_changes: z.boolean(),
    })
    .safeParse(
      await razorpayRequest(
        `subscriptions/${encodeURIComponent(input.providerSubscriptionId)}`,
        "GET",
      ),
    );
  return (
    fetched.success &&
    fetched.data.id === input.providerSubscriptionId &&
    fetched.data.plan_id === input.currentPlanId &&
    fetched.data.current_end === input.currentPeriodEnd.getTime() / 1000 &&
    ["authenticated", "active"].includes(fetched.data.status) &&
    fetched.data.payment_method === "card" &&
    !fetched.data.has_scheduled_changes
  );
}

export async function scheduleRazorpayPlanChange(input: {
  providerSubscriptionId: string;
  planId: string;
}) {
  const updated = razorpaySubscriptionUpdateSchema.safeParse(
    await razorpayRequest(
      `subscriptions/${encodeURIComponent(input.providerSubscriptionId)}`,
      "PATCH",
      {
        plan_id: input.planId,
        schedule_change_at: "cycle_end",
        customer_notify: false,
      },
    ),
  );
  if (
    !updated.success ||
    updated.data.id !== input.providerSubscriptionId ||
    updated.data.plan_id !== input.planId
  ) {
    throw new Error(
      "The billing provider could not confirm the scheduled plan change.",
    );
  }
  return {
    providerPlanId: updated.data.plan_id,
    currentPeriodEnd: epochDate(updated.data.current_end),
  };
}

function epochDate(value: number | null | undefined): Date | null {
  return value === null || value === undefined ? null : new Date(value * 1000);
}
