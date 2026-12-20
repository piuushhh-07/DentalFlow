import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";

import {
  auditHistoryFilter,
  auditOperatorIds,
  readAuditHistory,
} from "./audit-history";
import { requirePlatformAdmin } from "./server-auth";

export async function loadAuditHistory(outcome: unknown) {
  const allowed = auditOperatorIds(process.env);
  if (allowed.length === 0) notFound();
  await requirePlatformAdmin("VIEW_AUDIT_HISTORY", allowed);
  return readAuditHistory(
    prisma,
    auditHistoryFilter(outcome),
    process.env.DENTALFLOW_PLATFORM_AUDIT_COMMERCIAL_HISTORY_ENABLED === "true",
    new Date(),
    process.env.DENTALFLOW_PLATFORM_AUDIT_EXTENDED_HISTORY_ENABLED === "true",
  );
}
