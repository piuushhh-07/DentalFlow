import { createDigitalPrescription } from "@/features/prescriptions/lib/prescription-repository";
import { createPrescriptionSchema } from "@/features/prescriptions/lib/prescription-validation";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma as db } from "@/lib/db/prisma";
import { getClinicPatient } from "@/features/patients/lib/patient-repository";
import { exportClinicPatientData } from "@/features/patients/lib/patient-export-repository";
import { listPatientAppointments } from "@/features/appointments/lib/appointment-repository";
import { listPatientTreatmentPlans } from "@/features/treatments/lib/treatment-repository";
import { listPatientPrescriptions } from "@/features/prescriptions/lib/prescription-repository";
import { listPatientDentalClinicalRecords } from "@/features/clinical-records/lib/clinical-record-repository";
import { getSubscriptionPaymentRecord } from "@/features/billing/lib/subscription-payment-repository";
import { startClinicTrial } from "@/features/billing/lib/billing-repository";
async function user() {
  return (
    await db.userProfile.create({
      data: { id: randomUUID(), displayName: "Synthetic dentist" },
    })
  ).id;
}
async function fixture(label: string) {
  const owner = await user(),
    now = new Date();
  const clinicId = (
    await db.clinic.create({
      data: {
        name: label,
        publicBookingSlug: randomUUID(),
        memberships: { create: { userId: owner, role: "OWNER" } },
      },
    })
  ).id;
  await startClinicTrial(owner, clinicId, "PROFESSIONAL_ANNUAL");
  const subscriptionId = (
    await db.clinicSubscription.findFirstOrThrow({ where: { clinicId } })
  ).id;
  const paymentId = (
    await db.billingPayment.create({
      data: {
        clinicId,
        subscriptionId,
        amountMinor: 100,
        currency: "INR",
        status: "SUCCEEDED",
        paidAt: now,
        providerPaymentId: "pay_" + randomUUID(),
      },
    })
  ).id;
  const patientId = (
    await db.patient.create({
      data: {
        clinicId,
        fullName: "Synthetic " + label,
        phoneNumber: "0000000000",
        normalizedPhone: "+910000000000",
      },
    })
  ).id;
  const data = { clinicId, patientId };
  await db.appointment.create({
    data: {
      ...data,
      scheduledAt: new Date(+now + 86400000),
      durationMinutes: 30,
      dentistName: "Synthetic",
      chairLabel: "One",
      type: "Check",
    },
  });
  const plan = await db.treatmentPlan.create({
    data: { ...data, name: "Check", type: "SCALING" },
  });
  await db.treatmentFinancialEntry.create({
    data: {
      ...data,
      treatmentPlanId: plan.id,
      createdByUserId: owner,
      entryType: "PAYMENT",
      paymentMethod: "CASH",
      paidAt: now,
      amount: 100,
      requestHash: "a".repeat(64),
    },
  });
  await db.dentalClinicalRecord.create({
    data: { ...data, createdByUserId: owner },
  });
  await createDigitalPrescription(
    clinicId,
    patientId,
    owner,
    createPrescriptionSchema.parse({
      authorConfirmed: true,
      prescriptionDate: "2026-11-02",
      authorRegistrationNumber: "SYNTHETIC-1",
      medicines: [
        {
          medicineName: "Synthetic medicine",
          dosage: "One unit",
          frequency: "As directed",
          route: "Oral",
          duration: "Three days",
          quantity: "3 tablets",
          instructions: "Synthetic",
        },
      ],
    }),
  );
  return { ...data, owner, paymentId };
}
export async function exerciseThreeClinics() {
  const clinics: Awaited<ReturnType<typeof fixture>>[] = [];
  for (const label of ["Alpha", "Beta", "Gamma"])
    clinics.push(await fixture(label));
  for (const actor of clinics)
    for (const target of clinics) {
      const c = actor.clinicId,
        p: string = target.patientId,
        own: boolean = actor === target;
      assert.equal(!!(await getClinicPatient(c, p)), own);
      assert.equal(
        !!(await getSubscriptionPaymentRecord(c, target.paymentId)),
        own,
      );
      assert.equal(
        (await listPatientAppointments(c, p)).upcomingCount,
        Number(own),
      );
      for (const read of [
        listPatientTreatmentPlans,
        listPatientPrescriptions,
        listPatientDentalClinicalRecords,
      ])
        assert.equal((await read(c, p)).length, Number(own));
      const result = await exportClinicPatientData(c, p, actor.owner);
      assert.equal(!!result, own);
      if (result) {
        assert.equal(result.patient.treatmentFinancialEntries.length, 1);
        assert.equal(result.patient.clinicId, c);
      }
      if (!own)
        await assert.rejects(
          db.dentalClinicalRecord.create({
            data: { clinicId: c, patientId: p, createdByUserId: actor.owner },
          }),
          { code: "P2003" },
        );
    }
  assert.equal(
    await db.patientDataExportAudit.count({
      where: { clinicId: { in: clinics.map((c) => c.clinicId) } },
    }),
    3,
  );
}
