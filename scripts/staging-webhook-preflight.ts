const receiverUrl =
  "https://dentalflow-staging-webhook.vercel.app/api/webhooks/razorpay";

export async function verifyStagingWebhookReceiver(request = fetch) {
  const response = await request(receiverUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });

  if (response.status !== 400) {
    throw new Error("Staging webhook receiver is not ready.");
  }
  const payload: unknown = await response.json();
  if (
    !payload ||
    typeof payload !== "object" ||
    !("error" in payload) ||
    payload.error !== "Invalid webhook signature."
  ) {
    throw new Error("Staging webhook receiver returned an unexpected response.");
  }
}
