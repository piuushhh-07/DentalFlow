import assert from "node:assert/strict";
import { createPrismaClient } from "../src/lib/db/prisma-client";
import { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";
import { storedTrialConsentSchema } from "../src/features/billing/lib/trial-consent";
import { isStagingWebhookTarget } from "../src/features/billing/lib/staging-webhook-target";
import { matchesCapturedCharge } from "./staging-charge-evidence";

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
  assert.ok(phase === "first" || phase === "renewal");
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
    const plan = DENTALFLOW_COMMERCIAL_PLANS.find(
      (entry) => entry.code === subscription.planVersion.code,
    );
    assert.ok(plan);
    assert.equal(consent.amountMinor, plan.amountMinor);
    assert.equal(consent.interval, plan.interval);
    assert.equal(subscription.planVersion.amountMinor, plan.amountMinor);
    assert.equal(subscription.planVersion.interval, plan.interval);
    assert.ok(subscription.trialStartedAt && subscription.trialEndsAt);
    assert.equal(+subscription.trialEndsAt, consent.firstChargeAt);
    assert.ok(+subscription.trialStartedAt <= consent.checkoutExpiresAt);
    const providerId = subscription.providerSubscriptionId;
    assert.ok(providerId);
    const remote = await provider(
      "subscriptions/" + encodeURIComponent(providerId),
    );
    assert.equal(remote.id, providerId);
    assert.equal(remote.plan_id, subscription.planVersion.providerPlanId);
    assert.equal(remote.notes.local_subscription_id, subscription.id);
    assert.equal(remote.start_at * 1000, consent.firstChargeAt);
    assert.equal(remote.paid_count, subscription.payments.length);
    const requiredCount = phase === "first" ? 1 : 2;
    assert.ok(
      subscription.payments.length >= requiredCount,
      "Scheduled captured charges are not yet evidenced",
    );

    let previousEnd: number | undefined;
    for (const payment of subscription.payments) {
      assert.equal(payment.clinicId, claim.clinicId);
      assert.equal(payment.amountMinor, plan.amountMinor);
      assert.equal(payment.currency, "INR");
      assert.ok(payment.paidAt);
      assert.ok(+payment.paidAt >= consent.firstChargeAt);
      const captured = await provider(
        "payments/" + encodeURIComponent(payment.providerPaymentId),
      );
      assert.equal(captured.id, payment.providerPaymentId);
      assert.equal(captured.status, "captured");
      assert.equal(captured.amount, payment.amountMinor);
      assert.equal(captured.currency, payment.currency);
      assert.equal(captured.captured, true);
      const events = await db.billingWebhookEvent.findMany({
        where: {
          status: "PROCESSED",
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
      });
      const event = events.find((entry) =>
        matchesCapturedCharge(entry.payload, providerId, payment),
      );
      assert.ok(event, "Missing matching processed charge webhook");
      assert.ok(+event.eventCreatedAt >= consent.firstChargeAt);
      const payload = event.payload as {
        subscription: { currentStart: string; currentEnd: string };
      };
      const start = Date.parse(payload.subscription.currentStart);
      const end = Date.parse(payload.subscription.currentEnd);
      assert.ok(Number.isFinite(start) && Number.isFinite(end));
      assert.ok(end > start);
      if (previousEnd === undefined) {
        assert.ok(start >= consent.firstChargeAt);
      } else {
        assert.ok(start >= previousEnd, "Renewal periods overlap");
      }
      previousEnd = end;
    }
    assert.ok(subscription.currentPeriodEnd);
    assert.equal(+subscription.currentPeriodEnd, previousEnd);
    assert.equal(remote.current_end * 1000, previousEnd);
    console.log(
      "Verified Test Mode captured charges and matching persisted webhooks:",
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
