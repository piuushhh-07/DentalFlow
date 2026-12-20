import assert from "node:assert/strict";
import { createPrismaClient } from "../src/lib/db/prisma-client";
import { storedTrialConsentSchema } from "../src/features/billing/lib/trial-consent";
import { isStagingWebhookTarget } from "../src/features/billing/lib/staging-webhook-target";
import {
  selectEvidencePlan,
  verifyActiveAutoPayEvidence,
  verifyEvidenceCaptureCount,
  verifyProviderCapturedCharge,
  verifyProcessedAuthorization,
  verifyProcessedCancellation,
  verifyProcessedCharge,
  verifyTrialCancellation,
  verifyTrialSchedule,
} from "./staging-charge-evidence";

function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error("Missing " + key);
  return value;
}

async function main() {
  const connection = required("STAGING_DATABASE_URL");
  const key = required("RAZORPAY_KEY_ID");
  assert.ok(isStagingWebhookTarget(connection, key));
  const auth = Buffer.from(
    key + ":" + required("RAZORPAY_KEY_SECRET"),
  ).toString("base64");
  const ownerId = required("BILLING_TEST_OWNER_ID");
  const phase = required("BILLING_TEST_CHARGE_PHASE");
  assert.ok(
    phase === "cancellation" || phase === "first" || phase === "renewal",
  );
  const expectedPlanCode = required("BILLING_TEST_PLAN_CODE");
  const db = createPrismaClient(connection);

  // Read-only evidence. Never simulate events or move the provider schedule.
  async function provider(path: string) {
    const response = await fetch("https://api.razorpay.com/v1/" + path, {
      method: "GET",
      headers: { Authorization: "Basic " + auth },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    assert.ok(response.ok, "Test Mode provider lookup failed");
    return response.json();
  }

  try {
    const claim = await db.billingTrialClaim.findUniqueOrThrow({
      where: { ownerId },
    });
    const consent = storedTrialConsentSchema.parse(claim.consent);
    const subscription = await db.clinicSubscription.findUniqueOrThrow({
      where: { id: consent.subscriptionId },
      include: {
        clinic: true,
        planVersion: true,
        payments: {
          where: { status: "SUCCEEDED" },
          orderBy: [{ paidAt: "asc" }, { id: "asc" }],
        },
      },
    });
    assert.equal(subscription.clinicId, claim.clinicId);
    assert.match(subscription.clinic.name, /^Synthetic billing [a-f0-9-]+$/);
    assert.equal(subscription.planVersionId, consent.planVersionId);
    const plan = selectEvidencePlan(
      expectedPlanCode,
      subscription.planVersion.code,
    );
    assert.equal(consent.amountMinor, plan.amountMinor);
    assert.equal(consent.interval, plan.interval);
    assert.equal(subscription.planVersion.amountMinor, plan.amountMinor);
    assert.equal(subscription.planVersion.interval, plan.interval);
    assert.ok(subscription.trialStartedAt && subscription.trialEndsAt);
    verifyTrialSchedule(subscription, consent);
    const providerId = subscription.providerSubscriptionId;
    const planId = subscription.planVersion.providerPlanId;
    assert.ok(providerId && planId);
    const remote = await provider(
      "subscriptions/" + encodeURIComponent(providerId),
    );
    assert.equal(remote.id, providerId);
    assert.equal(remote.plan_id, planId);
    assert.equal(remote.notes?.clinic_id, claim.clinicId);
    assert.equal(remote.notes?.local_subscription_id, subscription.id);
    assert.equal(remote.start_at * 1000, consent.firstChargeAt);
    assert.equal(remote.expire_by * 1000, consent.checkoutExpiresAt);
    assert.equal(remote.notes?.plan_code, plan.code);
    assert.equal(
      remote.notes?.plan_version,
      String(subscription.planVersion.version),
    );
    const authorizations = await db.billingWebhookEvent.findMany({
      where: {
        eventType: "subscription.authenticated",
        status: "PROCESSED",
        payload: { path: ["subscription", "id"], equals: providerId },
      },
      take: 2,
    });
    verifyProcessedAuthorization(authorizations, subscription, planId);
    verifyEvidenceCaptureCount(
      phase,
      subscription.payments.map((payment) => payment.providerPaymentId),
      remote.paid_count,
    );
    if (phase === "cancellation") {
      const expected = {
        providerId,
        planId,
        trialStartedAt: subscription.trialStartedAt,
        firstChargeAt: consent.firstChargeAt,
      };
      verifyTrialCancellation(expected, subscription, remote);
      const cancellations = await db.billingWebhookEvent.findMany({
        where: {
          eventType: "subscription.cancelled",
          status: "PROCESSED",
          eventCreatedAt: {
            gte: expected.trialStartedAt,
            lt: new Date(expected.firstChargeAt),
          },
          payload: { path: ["subscription", "id"], equals: providerId },
        },
        select: {
          eventType: true,
          status: true,
          attemptCount: true,
          eventCreatedAt: true,
          receivedAt: true,
          processedAt: true,
          processingStartedAt: true,
          payload: true,
        },
        take: 2,
      });
      verifyProcessedCancellation(cancellations, expected);
      console.log(
        "Verified unpaid cancellation and processed webhook:",
        plan.code,
      );
      return;
    }
    verifyActiveAutoPayEvidence(subscription, remote, {
      clinicId: claim.clinicId,
      subscriptionId: subscription.id,
    });

    let latestPeriod = {
      start: consent.firstChargeAt,
      end: consent.firstChargeAt,
    };
    for (const payment of subscription.payments) {
      assert.equal(payment.clinicId, claim.clinicId);
      assert.equal(payment.amountMinor, plan.amountMinor);
      assert.equal(payment.currency, "INR");
      assert.ok(payment.paidAt);
      assert.ok(+payment.paidAt >= consent.firstChargeAt);
      const captured = await provider(
        "payments/" + encodeURIComponent(payment.providerPaymentId),
      );
      verifyProviderCapturedCharge(payment, captured);
      const events = await db.billingWebhookEvent.findMany({
        where: {
          status: "PROCESSED",
          processedAt: { not: null },
          eventType: "subscription.charged",
          AND: [
            { payload: { path: ["subscription", "id"], equals: providerId } },
            {
              payload: {
                path: ["payment", "id"],
                equals: payment.providerPaymentId,
              },
            },
          ],
        },
        orderBy: { eventCreatedAt: "asc" },
        take: 2,
      });
      latestPeriod = verifyProcessedCharge(
        events,
        { id: providerId, planId },
        payment,
        latestPeriod.end,
      );
    }
    assert.equal(
      subscription.currentPeriodStart?.getTime(),
      latestPeriod.start,
    );
    assert.equal(subscription.currentPeriodEnd?.getTime(), latestPeriod.end);
    assert.equal(remote.current_start * 1000, latestPeriod.start);
    assert.equal(remote.current_end * 1000, latestPeriod.end);
    console.log(
      "Verified Test Mode captured charges and matching persisted webhooks:",
      plan.code,
      phase,
      subscription.payments.length,
    );
  } finally {
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.name : "Evidence check failed");
  process.exitCode = 1;
});
