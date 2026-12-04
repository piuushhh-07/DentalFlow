import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import {
  BillingTrialUnavailableError,
  startClinicTrial,
  canOfferClinicTrial,
} from "@/features/billing/lib/billing-repository";
import {
  assertPatientCapacity,
  BillingAccessRestrictedError,
} from "@/features/billing/lib/billing-entitlements";
import { TRIAL_DURATION } from "@/features/billing/lib/trial-window";

export async function exerciseCardFreeTrial(ownerId: string, staffId: string) {
  const clinicIds = [randomUUID(), randomUUID()];
  try {
    for (const id of clinicIds) {
      await prisma.clinic.create({
        data: {
          id,
          name: "Synthetic trial clinic",
          publicBookingSlug: `trial-${id}`,
          memberships: {
            create: [
              { userId: ownerId, role: "OWNER" },
              { userId: staffId, role: "STAFF" },
            ],
          },
        },
      });
    }
    await assert.rejects(
      startClinicTrial(staffId, clinicIds[0], "STARTER_MONTHLY"),
      BillingTrialUnavailableError,
    );
    await assert.rejects(
      startClinicTrial(ownerId, clinicIds[0], "UNLISTED"),
      BillingTrialUnavailableError,
    );
    const results = await Promise.allSettled(
      clinicIds.map((id) =>
        startClinicTrial(ownerId, id, "PROFESSIONAL_ANNUAL"),
      ),
    );
    assert.equal(
      results.filter((result) => result.status === "fulfilled").length,
      1,
    );
    const denied = results.find((result) => result.status === "rejected");
    assert.ok(denied?.reason instanceof BillingTrialUnavailableError);
    const claim = await prisma.billingTrialClaim.findUniqueOrThrow({
      where: { ownerId },
    });
    const clinicId = claim.clinicId;
    const trial = await prisma.clinicSubscription.findFirstOrThrow({
      where: { clinicId },
      include: { planVersion: true },
    });
    assert.equal(trial.planVersion.displayName, "Professional");
    assert.ok(trial.trialEndsAt && trial.trialStartedAt);
    assert.equal(+trial.trialEndsAt - +trial.trialStartedAt, TRIAL_DURATION);
    assert.equal(trial.providerSubscriptionId, null);
    assert.equal(trial.checkoutUrl, null);
    assert.equal(trial.providerCheckoutAttemptedAt, null);
    await prisma.$transaction((tx) => assertPatientCapacity(tx, clinicId));
    const patient = await prisma.patient.create({
      data: {
        clinicId,
        fullName: "Synthetic trial patient",
        phoneNumber: "9990000123",
        normalizedPhone: "+919990000123",
      },
    });
    const end = new Date(Date.now() - 1);
    await prisma.clinicSubscription.update({
      where: { id: trial.id },
      data: {
        trialStartedAt: new Date(+end - TRIAL_DURATION),
        trialEndsAt: end,
      },
    });
    await assert.rejects(
      prisma.$transaction((tx) => assertPatientCapacity(tx, clinicId)),
      BillingAccessRestrictedError,
    );
    assert.ok(
      await prisma.patient.findUnique({ where: { id: patient.id, clinicId } }),
    );
    assert.equal(await prisma.billingPayment.count({ where: { clinicId } }), 0);
    await assert.rejects(
      startClinicTrial(ownerId, clinicId, "STARTER_MONTHLY"),
      BillingTrialUnavailableError,
    );
    await prisma.clinic.delete({ where: { id: clinicId } });
    const otherClinic = clinicIds.find((id) => id !== clinicId)!;
    assert.equal(await canOfferClinicTrial(ownerId, otherClinic), false);
    assert.equal(await canOfferClinicTrial(staffId, clinicId), false);
  } finally {
    await prisma.clinic.deleteMany({ where: { id: { in: clinicIds } } });
    await prisma.billingTrialClaim.deleteMany({
      where: { ownerId, clinicId: { in: clinicIds } },
    });
  }
}
