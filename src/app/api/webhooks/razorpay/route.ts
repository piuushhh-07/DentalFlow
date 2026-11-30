import { NextResponse } from "next/server";

import { verifyRazorpayWebhookSignature } from "@/features/billing/lib/razorpay-signature";
import {
  readRequestBodyWithLimit,
  RequestBodyTooLargeError,
} from "@/features/billing/lib/request-body-limit";

export const runtime = "nodejs";

const maxWebhookBytes = 1024 * 1024;

export async function POST(request: Request) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("Razorpay webhook secret is not configured.");
    return NextResponse.json(
      { error: "Webhook endpoint is not configured." },
      { status: 500 },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > maxWebhookBytes) {
    return NextResponse.json(
      { error: "Webhook body is too large." },
      { status: 413 },
    );
  }

  const eventId = request.headers.get("x-razorpay-event-id") ?? "";
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  let rawBytes: Uint8Array;
  try {
    rawBytes = await readRequestBodyWithLimit(request.body, maxWebhookBytes);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        { error: "Webhook body is too large." },
        { status: 413 },
      );
    }
    throw error;
  }
  if (!verifyRazorpayWebhookSignature(rawBytes, signature, webhookSecret)) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 400 },
    );
  }
  if (!eventId || eventId.length > 120) {
    return NextResponse.json(
      { error: "Invalid webhook event ID." },
      { status: 400 },
    );
  }

  let rawBody: string;
  try {
    rawBody = new TextDecoder("utf-8", { fatal: true }).decode(rawBytes);
  } catch {
    return NextResponse.json(
      { error: "Invalid webhook encoding." },
      { status: 400 },
    );
  }

  // This module initializes Prisma; load it only when a webhook request runs.
  const razorpayWebhook = await import(
    "@/features/billing/lib/razorpay-webhook"
  );
  try {
    const result = await razorpayWebhook.processRazorpayWebhook(
      eventId,
      rawBody,
    );
    return NextResponse.json({ received: true, result }, { status: 200 });
  } catch (error) {
    if (
      error instanceof razorpayWebhook.InvalidRazorpayEventError ||
      error instanceof razorpayWebhook.RazorpayWebhookEventConflictError
    ) {
      return NextResponse.json(
        { error: "Invalid webhook event." },
        { status: 400 },
      );
    }
    if (error instanceof razorpayWebhook.RazorpayWebhookProcessingBusyError) {
      return NextResponse.json(
        { error: "Webhook event is being processed." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Webhook event processing failed." },
      { status: 500 },
    );
  }
}
