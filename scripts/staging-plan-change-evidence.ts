import assert from "node:assert/strict";
import { z } from "zod";

import { createPrismaClient } from "../src/lib/db/prisma-client";
import { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";
import { verifyScheduledPlanChangeEvidence } from "../src/features/billing/lib/staging-plan-change-evidence";
import { isStagingWebhookTarget } from "../src/features/billing/lib/staging-webhook-target";
import { storedTrialConsentSchema } from "../src/features/billing/lib/trial-consent";

function required(name: string) {
  const value = process.env[name];
  if (!value?.trim()) throw new Error("Missing evidence configuration");
  return value;
}

function commercialPlan(code: string) {
  const plan = DENTALFLOW_COMMERCIAL_PLANS.find((entry) => entry.code === code);
  assert.ok(plan, "Unknown commercial plan");
  return plan;
}

async function main() {
  const connection = required("STAGING_DATABASE_URL");
  const key = required("RAZORPAY_KEY_ID");
  assert.ok(isStagingWebhookTarget(connection, key));
  required("SUPABASE_CA_CERT");
  const ownerId = z.string().uuid().parse(required("BILLING_TEST_OWNER_ID"));
  const from = commercialPlan(required("BILLING_TEST_CURRENT_PLAN"));
  const to = commercialPlan(required("BILLING_TEST_TARGET_PLAN"));
  const direction = required("BILLING_TEST_CHANGE_DIRECTION");
  assert.ok(direction === "upgrade" || direction === "downgrade");
  assert.equal(from.interval, to.interval);
  assert.ok(
    direction === "upgrade"
      ? to.amountMinor > from.amountMinor
      : to.amountMinor < from.amountMinor,
  );

  const auth = Buffer.from(
    key + ":" + required("RAZORPAY_KEY_SECRET"),
  ).toString("base64");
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
        planVersion: true,
        pendingPlanVersion: true,
        payments: {
          where: { status: "SUCCEEDED" },
          orderBy: [{ paidAt: "desc" }, { id: "desc" }],
          take: 1,
        },
      },
    });
    assert.match(subscription.clinic.name, /^Synthetic billing [a-f0-9-]+$/);
    assert.equal(subscription.clinicId, claim.clinicId);
    assert.equal(subscription.status, "ACTIVE");
    assert.equal(subscription.cancelAtPeriodEnd, false);
    assert.ok(
      subscription.currentPeriodStart &&
        subscription.currentPeriodEnd &&
        subscription.pendingPlanChangeAt,
    );
    assert.equal(
      +subscription.pendingPlanChangeAt,
      +subscription.currentPeriodEnd,
    );
    const current = subscription.planVersion;
    const pending = subscription.pendingPlanVersion;
    assert.ok(pending);
    for (const [version, plan] of [
      [current, from],
      [pending, to],
    ] as const) {
      assert.equal(version.code, plan.code);
      assert.equal(version.amountMinor, plan.amountMinor);
      assert.equal(version.currency, "INR");
      assert.equal(version.interval, plan.interval);
      assert.equal(version.intervalCount, plan.intervalCount);
    }
    const payment = subscription.payments[0];
    assert.ok(payment?.paidAt);
    assert.equal(payment.clinicId, claim.clinicId);
    assert.equal(payment.amountMinor, from.amountMinor);
    assert.equal(payment.currency, "INR");
    assert.ok(payment.paidAt >= subscription.currentPeriodStart);
    assert.ok(payment.paidAt < subscription.currentPeriodEnd);

    const providerId = subscription.providerSubscriptionId;
    const currentPlanId = current.providerPlanId;
    const targetPlanId = pending.providerPlanId;
    assert.ok(providerId && /^sub_[A-Za-z0-9]+$/.test(providerId));
    assert.ok(currentPlanId && /^plan_[A-Za-z0-9]+$/.test(currentPlanId));
    assert.ok(targetPlanId && /^plan_[A-Za-z0-9]+$/.test(targetPlanId));
    const path = "https://api.razorpay.com/v1/subscriptions/" + providerId;
    const read = async (url: string) => {
      const response = await fetch(url, {
        method: "GET",
        headers: { Authorization: "Basic " + auth },
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      assert.ok(response.ok, "Test Mode subscription lookup failed");
      return response.json();
    };
    const remote = await read(path);
    const scheduled = await read(path + "/retrieve_scheduled_changes");
    verifyScheduledPlanChangeEvidence(
      {
        providerId,
        clinicId: claim.clinicId,
        subscriptionId: subscription.id,
        currentPlanId,
        targetPlanId,
        periodEnd: subscription.currentPeriodEnd,
      },
      remote,
      scheduled,
    );
    console.log(
      "Verified scheduled Test Mode plan change:",
      from.code,
      to.code,
    );
    console.log(
      "Renewal capture and post-change access require separate evidence.",
    );
  } finally {
    await db.$disconnect();
  }
}

void main().catch(() => {
  console.error("Staging plan-change evidence did not verify.");
  process.exitCode = 1;
});
