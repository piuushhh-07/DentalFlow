const receiverUrl =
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
