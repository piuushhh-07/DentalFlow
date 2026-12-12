import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { TestContext } from "node:test";
import { prisma } from "@/lib/db/prisma";
import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";
import { readClinicSubscriptionAccess } from "@/features/billing/lib/subscription-access";
import { canUsePaidEntitlements } from "@/features/billing/lib/billing-validation";
import { readLifecycleAnalytics } from "@/features/platform-admin/lib/lifecycle-analytics";
import { processRazorpayWebhook } from "@/features/billing/lib/razorpay-webhook";
import {
  TRIAL_AUTHORIZATION_WINDOW,
  TRIAL_DURATION,
} from "@/features/billing/lib/trial-window";

const syntheticId = (prefix: string) =>
  prefix + randomUUID().replaceAll("-", "");

export async function exerciseAutoPayLifecycle(context: TestContext) {
  for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
    await context.test(plan.code, async () => {
      // Historical synthetic timestamps avoid any real wait or provider calls.
      const attemptedAt = new Date("2023-01-01T00:00:00Z");
      const deadline = new Date(+attemptedAt + TRIAL_AUTHORIZATION_WINDOW);
      const endsAt = new Date(+deadline + TRIAL_DURATION);
      const nextPeriod = (start: Date) => {
        const end = new Date(start);
        end.setUTCMonth(
          end.getUTCMonth() + (plan.interval === "MONTH" ? 1 : 12),
        );
        return end;
      };
      const providerPlanId = syntheticId("plan_");
      const version = await prisma.billingPlanVersion.create({
        data: {
          code: syntheticId("integration-autopay-"),
          version: 1,
          displayName: plan.displayName,
          currency: "INR",
          amountMinor: plan.amountMinor,
          interval: plan.interval,
          intervalCount: plan.intervalCount,
          totalBillingCycles: plan.totalBillingCycles,
          trialDays: 7,
          graceDays: 7,
          entitlements: plan.entitlements,
          providerPlanId,
          availableForSale: false,
        },
      });
      const clinicIds: string[] = [];
      const eventIds: string[] = [];
      const cohortAsOf = new Date(+endsAt + 8 * 24 * 60 * 60 * 1000);
      const baseline = await readLifecycleAnalytics(prisma, cohortAsOf);
      try {
        for (const cancel of [true, false]) {
          const clinicId = randomUUID();
          clinicIds.push(clinicId);
          await prisma.clinic.create({
            data: {
              id: clinicId,
              name: "Synthetic AutoPay clinic",
              publicBookingSlug: "autopay-" + clinicId,
            },
          });
          const patient = await prisma.patient.create({
            data: {
              clinicId,
              fullName: "Synthetic AutoPay patient",
              phoneNumber: "9990000123",
              normalizedPhone: "+919990000123",
            },
          });
          const providerId = syntheticId("sub_");
          const subscription = await prisma.clinicSubscription.create({
            data: {
              clinicId,
              planVersionId: version.id,
              status: "CHECKOUT_PENDING",
              providerSubscriptionId: providerId,
              providerCheckoutAttemptedAt: attemptedAt,
              checkoutExpiresAt: deadline,
              trialEndsAt: endsAt,
            },
          });
          await prisma.billingTrialClaim.create({
            data: {
              ownerId: randomUUID(),
              clinicId,
              claimedAt: attemptedAt,
              consent: {
                termsVersion: "autopay-v1",
                accepted: true,
                subscriptionId: subscription.id,
                currency: "INR",
                amountMinor: plan.amountMinor,
              },
            },
          });
          const read = () =>
            prisma.clinicSubscription.findUniqueOrThrow({
              where: { id: subscription.id },
              include: {
                payments: { where: { status: "SUCCEEDED" } },
              },
            });
          const send = async (
            event: string,
            status: string,
            at: Date,
            payment?: { id: string; amount: number },
            eventId = syntheticId("evt_"),
            periodStart = at,
          ) => {
            eventIds.push(eventId);
            return processRazorpayWebhook(
              eventId,
              JSON.stringify({
                entity: "event",
                event,
                created_at: +at / 1000,
                payload: {
                  subscription: {
                    entity: {
                      id: providerId,
                      plan_id: providerPlanId,
                      status,
                      current_start: +periodStart / 1000,
                      current_end: +nextPeriod(periodStart) / 1000,
                    },
                  },
                  ...(payment
                    ? {
                        payment: {
                          entity: {
                            id: payment.id,
                            status: "captured",
                            amount: payment.amount,
                            currency: "INR",
                            created_at: +at / 1000,
                          },
                        },
                      }
                    : {}),
                },
              }),
            );
          };
          assert.equal(
            canUsePaidEntitlements(await read(), attemptedAt),
            false,
          );
          await send(
            "subscription.authenticated",
            "authenticated",
            attemptedAt,
          );
          const trial = await read();
          assert.equal(trial.status, "TRIALING");
          assert.equal(+trial.trialStartedAt!, +attemptedAt);
          const access = await readClinicSubscriptionAccess(prisma, clinicId);
          assert.equal(canUsePaidEntitlements(access, attemptedAt), true);
          assert.equal(canUsePaidEntitlements(access, endsAt), false);
          assert.equal(canUsePaidEntitlements(trial, attemptedAt), true);
          assert.equal(canUsePaidEntitlements(trial, endsAt), false);
          assert.equal(trial.payments.length, 0);

          const beforeCharge = new Date(+endsAt - 1000);
          if (cancel) {
            await send("subscription.cancelled", "cancelled", beforeCharge);
            const cancelled = await read();
            assert.equal(cancelled.status, "CANCELLED");
            assert.equal(cancelled.payments.length, 0);
            assert.equal(
              canUsePaidEntitlements(cancelled, beforeCharge),
              false,
            );
          } else {
            const payment = {
              id: syntheticId("pay_"),
              amount: plan.amountMinor,
            };
            await assert.rejects(
              send("subscription.charged", "active", beforeCharge, payment),
              /does not match the scheduled billing period/,
            );
            await assert.rejects(
              send("subscription.charged", "active", endsAt, {
                ...payment,
                amount: plan.amountMinor - 1,
              }),
              /amount or currency does not match/,
            );
            assert.equal((await read()).payments.length, 0);
            const eventId = syntheticId("evt_");
            assert.equal(
              await send(
                "subscription.charged",
                "active",
                endsAt,
                payment,
                eventId,
              ),
              "processed",
            );
            assert.equal(
              await send(
                "subscription.charged",
                "active",
                endsAt,
                payment,
                eventId,
              ),
              "duplicate",
            );
            const active = await read();
            assert.equal(active.status, "ACTIVE");
            assert.equal(active.payments.length, 1);
            assert.equal(active.payments[0].amountMinor, plan.amountMinor);
            assert.equal(canUsePaidEntitlements(active, endsAt), true);
            const renewalAt = nextPeriod(endsAt);
            assert.equal(+active.currentPeriodEnd!, +renewalAt);
            await send("subscription.charged", "active", renewalAt, {
              id: syntheticId("pay_"),
              amount: plan.amountMinor,
            });
            const renewed = await read();
            assert.equal(renewed.payments.length, 2);
            assert.equal(+renewed.currentPeriodEnd!, +nextPeriod(renewalAt));
            assert.equal(canUsePaidEntitlements(renewed, renewalAt), true);
            assert.equal(
              canUsePaidEntitlements(renewed, nextPeriod(renewalAt)),
              false,
            );
            // A distinct captured payment can arrive with a newer event
            // timestamp but a previously settled period. Keep its receipt
            // without regressing the current access window or watermark.
            const lateAt = new Date(+renewalAt + 1000);
            const latePayment = {
              id: syntheticId("pay_"),
              amount: plan.amountMinor,
            };
            await send(
              "subscription.charged",
              "active",
              lateAt,
              latePayment,
              syntheticId("evt_"),
              endsAt,
            );
            const afterLate = await read();
            assert.equal(afterLate.status, "ACTIVE");
            assert.equal(afterLate.payments.length, 3);
            assert.ok(
              afterLate.payments.some(
                (row) => row.providerPaymentId === latePayment.id,
              ),
            );
            assert.deepEqual(
              afterLate.currentPeriodStart,
              renewed.currentPeriodStart,
            );
            assert.deepEqual(
              afterLate.currentPeriodEnd,
              renewed.currentPeriodEnd,
            );
            assert.deepEqual(
              afterLate.lastProviderEventCreatedAt,
              renewed.lastProviderEventCreatedAt,
            );
            assert.equal(canUsePaidEntitlements(afterLate, lateAt), true);
            await send(
              "subscription.completed",
              "completed",
              nextPeriod(renewalAt),
            );
            const expired = await read();
            assert.equal(expired.status, "EXPIRED");
            assert.equal(expired.payments.length, 3);
            assert.equal(
              canUsePaidEntitlements(expired, nextPeriod(renewalAt)),
              false,
            );
          }
          assert.ok(
            await prisma.patient.findUnique({
              where: { id: patient.id, clinicId },
            }),
          );
        }
        const cohort = await readLifecycleAnalytics(prisma, cohortAsOf);
        assert.equal(cohort.matured - baseline.matured, BigInt(2));
        assert.equal(cohort.converted - baseline.converted, BigInt(1));
      } finally {
        await prisma.billingTrialClaim.deleteMany({
          where: { clinicId: { in: clinicIds } },
        });
        await prisma.billingWebhookEvent.deleteMany({
          where: { providerEventId: { in: eventIds } },
        });
        await prisma.clinic.deleteMany({
          where: { id: { in: clinicIds } },
        });
        await prisma.billingPlanVersion.delete({ where: { id: version.id } });
      }
    });
  }
}
