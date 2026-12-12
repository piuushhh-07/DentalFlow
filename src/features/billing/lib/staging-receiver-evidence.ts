import { z } from "zod";

import { isStagingBillingTarget } from "./staging-webhook-target";

export const receiverUrl =
  "https://dentalflow-staging-webhook.vercel.app/api/webhooks/razorpay";

const receiverTimeoutMs = 15_000;

export class StagingWebhookPreflightError extends Error {}

export async function verifyStagingWebhookReceiver(request = fetch) {
  let response: Response;
  try {
    response = await request(receiverUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
      redirect: "error",
      signal: AbortSignal.timeout(receiverTimeoutMs),
    });
  } catch {
    throw new StagingWebhookPreflightError(
      "Could not reach the staging webhook receiver within the preflight deadline.",
    );
  }

  if (response.status !== 400) {
    throw new StagingWebhookPreflightError(
      "Staging webhook receiver is not ready.",
    );
  }
  const payload: unknown = await response.json().catch(() => null);
  if (
    !payload ||
    typeof payload !== "object" ||
    !("error" in payload) ||
    payload.error !== "Invalid webhook signature."
  ) {
    throw new StagingWebhookPreflightError(
      "Staging webhook receiver: unexpected response.",
    );
  }
}

const maximumLookups = 10;

type ExpiredCheckout = {
  providerSubscriptionId: string | null;
  planVersion: { providerPlanId: string | null };
};

const remoteSchema = z.object({
  id: z.string(),
  plan_id: z.string(),
  status: z.enum([
    "created",
    "authenticated",
    "active",
    "pending",
    "halted",
    "cancelled",
    "completed",
    "expired",
    "paused",
  ]),
  paid_count: z.number().int().nonnegative(),
});

export async function checkStagingReceiverAndExpiredCheckouts(
  env: Record<string, string | undefined>,
  loadExpired: () => Promise<ExpiredCheckout[]>,
  getSubscription: (id: string) => Promise<unknown>,
  request = fetch,
) {
  if (
    env.DENTALFLOW_AUTOPAY_TRIALS_ENABLED !== "true" ||
    !isStagingBillingTarget(env)
  )
    return null;

  const checkedAt = new Date().toISOString();
  const receiver = await verifyStagingWebhookReceiver(request).then(
    () => true,
    () => false,
  );
  let rows: ExpiredCheckout[];
  try {
    rows = await loadExpired();
  } catch {
    return { checkedAt, receiver, expired: null };
  }
  const bounded = rows.slice(0, maximumLookups);
  const outcomes = await Promise.all(
    bounded.map(async (row) => {
      const id = row.providerSubscriptionId;
      if (!id || !/^sub_[A-Za-z0-9]+$/.test(id)) return "unverified";
      try {
        const remote = remoteSchema.safeParse(await getSubscription(id));
        if (
          !remote.success ||
          remote.data.id !== id ||
          remote.data.plan_id !== row.planVersion.providerPlanId
        )
          return "unverified";
        if (remote.data.paid_count > 0) return "paid";
        if (["cancelled", "completed", "expired"].includes(remote.data.status))
          return "terminal";
        return "review";
      } catch {
        return "unverified";
      }
    }),
  );
  return {
    checkedAt,
    receiver,
    expired: {
      checked: bounded.length,
      more: rows.length > maximumLookups,
      terminal: outcomes.filter((outcome) => outcome === "terminal").length,
      review: outcomes.filter((outcome) => outcome === "review").length,
      paid: outcomes.filter((outcome) => outcome === "paid").length,
      unverified: outcomes.filter((outcome) => outcome === "unverified").length,
    },
  };
}
