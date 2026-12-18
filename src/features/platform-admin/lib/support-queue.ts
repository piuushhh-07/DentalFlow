import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

import { platformAdminIds } from "./authorization";

export function supportOperatorIds(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_PLATFORM_SUPPORT_ENABLED !== "true") return [];
  return platformAdminIds({
    DENTALFLOW_PLATFORM_ADMIN_ENABLED: env.DENTALFLOW_PLATFORM_ADMIN_ENABLED,
    DENTALFLOW_PLATFORM_ADMIN_USER_IDS:
      env.DENTALFLOW_PLATFORM_SUPPORT_USER_IDS,
  });
}

export function supportQueueFilters(values: Record<string, unknown>) {
  return {
    status: z
      .enum(["ALL", "OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"])
      .catch("OPEN")
      .parse(values.status),
    priority: z
      .enum(["ALL", "NORMAL", "HIGH"])
      .catch("ALL")
      .parse(values.priority),
    category: z
      .enum(["ALL", "ACCOUNT", "SUBSCRIPTION", "WORKSPACE", "TECHNICAL"])
      .parse(values.category ?? "ALL"),
    clinicId: z
      .union([z.literal(""), z.string().uuid()])
      .parse(values.clinicId ?? ""),
    ticketId: z
      .union([z.literal(""), z.string().uuid()])
      .parse(values.ticketId ?? ""),
  };
}

export async function readSupportQueue(
  db: Pick<PrismaClient, "supportTicket">,
  filters: ReturnType<typeof supportQueueFilters>,
) {
  return db.supportTicket.findMany({
    where: {
      ...(filters.status === "ALL" ? {} : { status: filters.status }),
      ...(filters.priority === "ALL" ? {} : { priority: filters.priority }),
      ...(filters.category === "ALL" ? {} : { category: filters.category }),
      ...(filters.clinicId ? { clinicId: filters.clinicId } : {}),
      ...(filters.ticketId ? { id: filters.ticketId } : {}),
    },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    take: 50,
    select: {
      id: true,
      clinicId: true,
      category: true,
      priority: true,
      status: true,
      createdAt: true,
      transitions: {
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 3,
        select: {
          fromStatus: true,
          toStatus: true,
          actorUserId: true,
          createdAt: true,
        },
      },
      replies: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 21,
        select: {
          id: true,
          senderRole: true,
          actorUserId: true,
          body: true,
          createdAt: true,
        },
      },
    },
  });
}
