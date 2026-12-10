"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { requireClinicMembership } from "@/features/auth/lib/server-auth";
import { supportTicketsEnabled } from "@/features/support/lib/ticket-repository";
import { prisma } from "@/lib/db/prisma";

import { notificationCentreEnabled } from "./lib/notification-centre";
import {
  markNotificationReceipts,
  notificationReceiptsEnabled,
  receiptSelection,
} from "./lib/notification-receipts";

export async function markNotificationsRead(
  clinicId: string,
  formData: FormData,
) {
  if (
    !notificationCentreEnabled(process.env) ||
    !notificationReceiptsEnabled(process.env)
  ) {
    notFound();
  }
  const id = z.string().uuid().safeParse(clinicId);
  if (!id.success) notFound();
  const identity = await requireClinicMembership(id.data, {
    allowUnpaid: true,
  });
  const base = `/clinic/${identity.clinicId}/notifications?result=`;
  const parsed = receiptSelection.safeParse(formData.get("selection"));
  if (!parsed.success) redirect(base + "invalid");

  let result: string;
  try {
    result = await prisma.$transaction((tx) =>
      markNotificationReceipts(tx, identity, parsed.data, {
        supportEnabled: supportTicketsEnabled(process.env),
        now: new Date(),
      }),
    );
  } catch {
    result = "unavailable";
  }
  redirect(base + result);
}
