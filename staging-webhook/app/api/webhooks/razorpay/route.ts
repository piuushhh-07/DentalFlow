import { POST as processWebhook } from "@/app/api/webhooks/razorpay/route";
import { isStagingWebhookTarget } from "@/features/billing/lib/staging-webhook-target";

export const runtime = "nodejs";

// Inspect only the shared handler's small error response. The original
// request stream belongs exclusively to signature verification.
async function rejectionReason(response: Response, hasSignature: boolean) {
  try {
    const body: unknown = await response.clone().json();
    if (body && typeof body === "object" && "error" in body) {
      switch (body.error) {
        case "Invalid webhook signature.":
          return hasSignature ? "signature_rejected" : "signature_missing";
        case "Invalid webhook event ID.":
          return "event_id_rejected";
        case "Invalid webhook encoding.":
          return "encoding_rejected";
        case "Invalid webhook event.":
          return "event_rejected";
      }
    }
  } catch {
    // Diagnostics must not change delivery behavior or disclose errors.
  }
  return "other_rejection";
}

export async function POST(request: Request) {
  if (
    !isStagingWebhookTarget(
      process.env.DATABASE_URL,
      process.env.RAZORPAY_KEY_ID,
    ) ||
    !process.env.RAZORPAY_WEBHOOK_SECRET
  ) {
    return Response.json(
      { error: "Staging receiver unavailable." },
      { status: 503 },
    );
  }
  const response = await processWebhook(request);
  // The public unsigned preflight has neither header. Never log their values.
  if (response.status === 400) {
    const hasSignature = Boolean(request.headers.get("x-razorpay-signature"));
    if (hasSignature || request.headers.has("x-razorpay-event-id")) {
      console.warn(
        "[staging-webhook]",
        await rejectionReason(response, hasSignature),
      );
    }
  }
  return response;
}
