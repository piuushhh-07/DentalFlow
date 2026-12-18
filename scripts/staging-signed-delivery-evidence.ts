import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { storedTrialConsentSchema } from "../src/features/billing/lib/trial-consent";
import { isStagingWebhookTarget } from "../src/features/billing/lib/staging-webhook-target";
import { verifyStagingWebhookReceiver } from "./staging-webhook-preflight";
import { checkStagingSigningSecret } from "./staging-webhook-signature-check";
import {
  authorizationRetryFingerprint,
  verifyAuthorizationRetryBaseline,
} from "./staging-authorization-retry";

export function verifyProcessedAuthorization(
  event: {
    providerEventId: string;
    eventType: string;
    status: string;
    attemptCount: number;
    eventCreatedAt: Date;
    processedAt: Date | null;
    receivedAt: Date;
    processingStartedAt: Date | null;
    payload: unknown;
  },
  expected: {
    eventId: string;
    providerId: string;
    planId: string;
    authorizedAt: Date;
    checkoutExpiresAt: number;
  },
) {
  assert.equal(event.providerEventId, expected.eventId);
  assert.equal(event.eventType, "subscription.authenticated");
  assert.equal(event.status, "PROCESSED");
  assert.ok(Number.isSafeInteger(event.attemptCount) && event.attemptCount > 0);
  assert.equal(event.processingStartedAt, null);
  assert.equal(+event.eventCreatedAt, +expected.authorizedAt);
  assert.ok(+event.eventCreatedAt <= expected.checkoutExpiresAt);
  assert.ok(event.processedAt && event.processedAt >= event.receivedAt);
  assert.ok(event.processedAt >= event.eventCreatedAt);
  assert.ok(
    z
      .object({
        eventType: z.literal("subscription.authenticated"),
        subscription: z.object({
          id: z.literal(expected.providerId),
          planId: z.literal(expected.planId),
          status: z.literal("authenticated"),
        }),
      })
      .safeParse(event.payload).success,
    "Processed authorization does not match the reserved mandate",
  );
}

function required(name: string) {
  const value = process.env[name];
  if (!value?.trim()) throw new Error("Missing evidence configuration");
  return value;
}

async function main() {
  const connection = required("STAGING_DATABASE_URL");
  const key = required("RAZORPAY_KEY_ID");
  assert.ok(isStagingWebhookTarget(connection, key));
  required("SUPABASE_CA_CERT");
  const ownerId = z.string().uuid().parse(required("BILLING_TEST_OWNER_ID"));
  const eventId = z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,120}$/)
    .parse(required("BILLING_TEST_EVENT_ID"));
  const retryBaseline = process.env.BILLING_TEST_RETRY_BASELINE ?? "";
  if (retryBaseline) assert.match(retryBaseline, /^[0-9a-f]{64}$/);
  const auth = Buffer.from(
    key + ":" + required("RAZORPAY_KEY_SECRET"),
  ).toString("base64");

  // Both probes omit an event ID and cannot apply a subscription event.
  await verifyStagingWebhookReceiver();
  await checkStagingSigningSecret(required("RAZORPAY_WEBHOOK_SECRET"));

  const { createPrismaClient } = await import("../src/lib/db/prisma-client");
  const db = createPrismaClient(connection);
  try {
    const claim = await db.billingTrialClaim.findUniqueOrThrow({
      where: { ownerId },
    });
    const consent = storedTrialConsentSchema.parse(claim.consent);
    const subscription = await db.clinicSubscription.findUniqueOrThrow({
      where: { id: consent.subscriptionId },
      include: {
        clinic: { select: { name: true } },
        planVersion: { select: { providerPlanId: true } },
      },
    });
    assert.match(subscription.clinic.name, /^Synthetic billing [a-f0-9-]+$/);
    assert.equal(subscription.clinicId, claim.clinicId);
    assert.equal(subscription.planVersionId, consent.planVersionId);
    assert.ok(subscription.trialStartedAt && subscription.trialEndsAt);
    assert.equal(+subscription.trialEndsAt, consent.firstChargeAt);
    const providerId = subscription.providerSubscriptionId;
    const planId = subscription.planVersion.providerPlanId;
    assert.ok(providerId && /^sub_[A-Za-z0-9]+$/.test(providerId));
    assert.ok(planId);
    const event = await db.billingWebhookEvent.findUniqueOrThrow({
      where: { providerEventId: eventId },
    });
    verifyProcessedAuthorization(event, {
      eventId,
      providerId,
      planId,
      authorizedAt: subscription.trialStartedAt,
      checkoutExpiresAt: consent.checkoutExpiresAt,
    });

    const authorizationCount = await db.billingWebhookEvent.count({
      where: {
        eventType: "subscription.authenticated",
        status: "PROCESSED",
        payload: { path: ["subscription", "id"], equals: providerId },
      },
    });
    assert.equal(authorizationCount, 1, "Expected one processed authorization");
    assert.ok(event.processedAt);
    const fingerprint = authorizationRetryFingerprint({
      eventId: event.providerEventId,
      providerId,
      subscriptionId: subscription.id,
      planId,
      receivedAt: event.receivedAt,
      processedAt: event.processedAt,
      eventCreatedAt: event.eventCreatedAt,
      attemptCount: event.attemptCount,
      trialStartedAt: subscription.trialStartedAt,
      trialEndsAt: subscription.trialEndsAt,
    });
    const retry = verifyAuthorizationRetryBaseline(fingerprint, retryBaseline);

    const response = await fetch(
      "https://api.razorpay.com/v1/subscriptions/" + providerId,
      {
        headers: { Authorization: "Basic " + auth },
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      },
    );
    assert.ok(response.ok, "Test Mode subscription lookup failed");
    const remote: unknown = await response.json();
    assert.ok(
      z
        .object({
          id: z.literal(providerId),
          plan_id: z.literal(planId),
          start_at: z.literal(consent.firstChargeAt / 1000),
          notes: z.object({
            clinic_id: z.literal(claim.clinicId),
            local_subscription_id: z.literal(subscription.id),
          }),
        })
        .safeParse(remote).success,
      "Provider mandate does not match the synthetic trial",
    );
    console.log(
      "Matched signing-secret probes, processed authorization and Test Mode mandate.",
    );
    console.log("Authorization retry fingerprint:", fingerprint);
    console.log(
      retry === "matched"
        ? "Stored authorization and trial unchanged from the baseline."
        : "Record this baseline before requesting an approved provider retry.",
    );
    console.log(
      "Attach Razorpay dashboard delivery and retry evidence separately.",
    );
  } finally {
    await db.$disconnect();
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  void main().catch(() => {
    console.error("Staging signed-delivery evidence did not verify.");
    process.exitCode = 1;
  });
}
