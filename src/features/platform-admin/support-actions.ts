"use server";

import { notFound, redirect } from "next/navigation";

import { prisma } from "@/lib/db/prisma";

import { requirePlatformAdmin } from "./lib/server-auth";
import { supportOperatorIds } from "./lib/support-queue";
import {
  supportTransitionInput,
  transitionSupportTicket,
} from "./lib/support-transition";

export async function updateSupportTicketStatus(formData: FormData) {
  const allowed = supportOperatorIds(process.env);
  if (
    process.env.DENTALFLOW_PLATFORM_SUPPORT_WRITES_ENABLED !== "true" ||
    !allowed.length
  ) {
    notFound();
  }
  const actor = await requirePlatformAdmin("UPDATE_SUPPORT_TICKET", allowed);
  const parsed = supportTransitionInput.safeParse({
    ticketId: formData.get("ticketId"),
    fromStatus: formData.get("fromStatus"),
    toStatus: formData.get("toStatus"),
  });
  const base = "/platform-admin/support?status=ALL&result=";
  if (!parsed.success) redirect(base + "invalid");

  let result: string;
  try {
    result = await prisma.$transaction((tx) =>
      transitionSupportTicket(tx, actor.userId, parsed.data),
    );
  } catch {
    result = "unavailable";
  }
  redirect(base + result);
}
