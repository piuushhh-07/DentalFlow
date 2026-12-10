import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { platformAdminIds } from "./authorization";

export function auditOperatorIds(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_PLATFORM_AUDIT_ENABLED !== "true") return [];
  const ids = env.DENTALFLOW_PLATFORM_AUDIT_USER_IDS;
  return platformAdminIds({
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: env.DENTALFLOW_PLATFORM_ADMIN_ENABLED,
    DENTALFLOW_PLATFORM_ADMIN_USER_IDS: ids,
  });
}

const filterSchema = z.enum(["ALL", "AUTHORIZED", "DENIED"]);
const PAGE_SIZE = 50;

export function auditHistoryFilter(value: unknown) {
  return filterSchema.catch("ALL").parse(value);
}

export async function readAuditHistory(
  db: Pick<PrismaClient, "platformOperatorAudit">,
  outcome: ReturnType<typeof auditHistoryFilter>,
  asOf = new Date(),
) {
  if (!Number.isFinite(+asOf)) throw new Error("Invalid audit date.");
  const start = new Date(+asOf - 30 * 24 * 60 * 60 * 1000);
  return db.platformOperatorAudit.findMany({
    where: {
      createdAt: { gte: start, lte: asOf },
      ...(outcome === "ALL" ? {} : { outcome }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE,
    select: {
      id: true,
      actorUserId: true,
      permission: true,
      outcome: true,
      createdAt: true,
    },
  });
}
