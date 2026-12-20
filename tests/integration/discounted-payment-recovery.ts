import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { canUsePaidEntitlements } from "@/features/billing/lib/billing-validation";
import {
  applyClaimedSubscriptionEvent,
  InvalidRazorpayPaymentError,
  parseRazorpaySubscriptionEvent,
} from "@/features/billing/lib/razorpay-webhook";
import {
  couponRedemptionKey,
  finalizePlatformCoupon,
  reservePlatformCoupon,
} from "@/features/platform-admin/lib/coupon-drafts";

const syntheticId = (prefix: string) =>
  prefix + randomUUID().replaceAll("-", "");

export async function exerciseDiscountedPaymentRecovery(ownerUserId: string) {
  const rollback = new Error("Rollback immutable coupon recovery fixture.");
  const clinicId = randomUUID();
  await assert.rejects(
    prisma.$transaction(
      async (tx) => {
        const at = new Date("2026-01-02T00:00:00Z");
        const providerPlanId = syntheticId("plan_");
        const offerId = syntheticId("offer_");
        const providerSubscriptionId = syntheticId("sub_");
        const plan = await tx.billingPlanVersion.create({
          data: {
            code: syntheticId("integration-coupon-"),
            version: 1,
            displayName: "Synthetic discounted subscription",
            amountMinor: 49900,
            currency: "INR",
            interval: "MONTH",
            totalBillingCycles: 12,
            trialDays: 0,
            entitlements: { maxPatients: 1 },
            providerPlanId,
          },
        });
        await tx.clinic.create({
          data: {
            id: clinicId,
            name: "Synthetic coupon clinic",
            publicBookingSlug: `coupon-${clinicId}`,
          },
        });
        const subscription = await tx.clinicSubscription.create({
          data: {
            clinicId,
            planVersionId: plan.id,
            providerSubscriptionId,
            status: "CHECKOUT_PENDING",
          },
        });
        const code = `QA-${randomUUID().slice(0, 8).toUpperCase()}`;
        await tx.platformCoupon.create({
          data: {
            code,
            version: 1,
            actorUserId: ownerUserId,
            planCodes: [plan.code],
            percent: 10,
            startsAt: new Date("2026-01-01T00:00:00Z"),
            endsAt: new Date("2026-02-01T00:00:00Z"),
            maxRedemptions: 1,
            firstSubscriptionOnly: true,
            providerOfferId: offerId,
            state: "ACTIVE",
          },
        });
        const key = couponRedemptionKey(clinicId, subscription.id, code);
        assert.equal(
          await reservePlatformCoupon(
            tx,
            {
              code,
              clinicId,
              ownerUserId,
              subscriptionId: subscription.id,
              redemptionKey: key,
              planCode: plan.code,
              originalMinor: plan.amountMinor,
            },
            at,
          ),
          "reserved",
        );
        assert.equal(
          await finalizePlatformCoupon(tx, key, subscription.id, at),
          "redeemed",
        );

        const paymentId = syntheticId("pay_");
        const receipt = () =>
          tx.billingPayment.findUniqueOrThrow({
            where: { providerPaymentId: paymentId },
          });
        const readAccess = () =>
          tx.clinicSubscription.findUniqueOrThrow({
            where: { id: subscription.id },
            include: { payments: { where: { status: "SUCCEEDED" } } },
          });
        const submit = (
          eventType:
            | "subscription.pending"
            | "subscription.halted"
            | "subscription.charged",
          date: Date,
          amount: number,
          id = paymentId,
          offer: string | null = offerId,
        ) => {
          const end = new Date(date);
          end.setUTCMonth(end.getUTCMonth() + 1);
          const charged = eventType === "subscription.charged";
          return applyClaimedSubscriptionEvent(
            tx,
            parseRazorpaySubscriptionEvent(
              syntheticId("evt_"),
              JSON.stringify({
                event: eventType,
                created_at: +date / 1000,
                payload: {
                  subscription: {
                    entity: {
                      id: providerSubscriptionId,
                      plan_id: providerPlanId,
                      offer_id: offer,
                      status: charged
                        ? "active"
                        : eventType === "subscription.pending"
                          ? "pending"
                          : "halted",
                      current_start: +date / 1000,
                      current_end: +end / 1000,
                    },
                  },
                  payment: {
                    entity: {
                      id,
                      amount,
                      currency: "INR",
                      offer_id: offer,
                      status: charged ? "captured" : "failed",
                      error_code: charged ? undefined : "SYNTHETIC_FAILURE",
                    },
                  },
                },
              }),
            ),
          );
        };
        // A mismatched failed receipt must never be recorded.
        await assert.rejects(
          submit("subscription.pending", at, 44800),
          InvalidRazorpayPaymentError,
        );
        assert.equal(
          await tx.billingPayment.count({
            where: { subscriptionId: subscription.id },
          }),
          0,
        );
        await submit("subscription.pending", at, 44910);
        const failure = await receipt();
        assert.equal(failure.status, "FAILED");
        assert.equal(failure.amountMinor, 44910);
        assert.equal(failure.failureCode, "SYNTHETIC_FAILURE");
        assert.equal(failure.paidAt, null);
        assert.equal(canUsePaidEntitlements(await readAccess(), at), false);
        await submit("subscription.halted", new Date(+at + 1000), 44910);
        assert.equal((await receipt()).id, failure.id);
        assert.equal(canUsePaidEntitlements(await readAccess(), at), false);

        const recoveredAt = new Date(+at + 2000);
        await submit("subscription.charged", recoveredAt, 44910);
        const recovered = await receipt();
        assert.equal(recovered.id, failure.id);
        assert.equal(recovered.status, "SUCCEEDED");
        assert.equal(recovered.failureCode, null);
        assert.equal(+recovered.paidAt!, +recoveredAt);
        assert.equal(
          canUsePaidEntitlements(await readAccess(), recoveredAt),
          true,
        );

        const renewalAt = new Date(recoveredAt);
        renewalAt.setUTCMonth(renewalAt.getUTCMonth() + 1);
        const renewalId = syntheticId("pay_");
        await assert.rejects(
          submit("subscription.pending", renewalAt, 44910, renewalId, null),
          InvalidRazorpayPaymentError,
        );
        await submit("subscription.pending", renewalAt, 49900, renewalId, null);
        assert.equal(
          (
            await tx.billingPayment.findUniqueOrThrow({
              where: { providerPaymentId: renewalId },
            })
          ).status,
          "FAILED",
        );
        await submit(
          "subscription.charged",
          new Date(+renewalAt + 1000),
          49900,
          renewalId,
          null,
        );
        assert.equal(
          await tx.billingPayment.count({
            where: { subscriptionId: subscription.id, status: "SUCCEEDED" },
          }),
          2,
        );
        throw rollback;
      },
      { timeout: 30_000 },
    ),
    (error) => error === rollback,
  );
  assert.equal(await prisma.clinic.count({ where: { id: clinicId } }), 0);
}
