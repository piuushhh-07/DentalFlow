import { POST as processWebhook } from "@/app/api/webhooks/razorpay/route";
import { isStagingWebhookTarget } from "@/features/billing/lib/staging-webhook-target";

export const runtime = "nodejs";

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
  return processWebhook(request);
}
