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

const PAGE_SIZE = 50;
const MAX_PAGE = 1000;

function supportQueuePage(value: unknown) {
  return typeof value === "string" && /^[1-9][0-9]{0,3}$/.test(value)
    ? Math.min(MAX_PAGE, Number(value))
    : 1;
}

export function supportQueueFilters(values: Record<string, unknown>) {
  return {
    page: supportQueuePage(values.page),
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

export function supportQueueHref(
  filters: ReturnType<typeof supportQueueFilters>,
  page: number,
) {
  const params = new URLSearchParams({
    status: filters.status,
    priority: filters.priority,
    category: filters.category,
    page: String(supportQueuePage(String(page))),
  });
  if (filters.clinicId) params.set("clinicId", filters.clinicId);
  if (filters.ticketId) params.set("ticketId", filters.ticketId);
  return "/platform-admin/support?" + params.toString();
}

export function supportTicketResultHref(ticketId: string, result: string) {
  const params = new URLSearchParams({ status: "ALL", result });
  const ticket = z.string().uuid().safeParse(ticketId);
  if (ticket.success) params.set("ticketId", ticket.data);
  return "/platform-admin/support?" + params.toString();
}

export async function readSupportQueue(
  db: Pick<PrismaClient, "supportTicket">,
  filters: ReturnType<typeof supportQueueFilters>,
) {
  const page = supportQueuePage(String(filters.page));
  const rows = await db.supportTicket.findMany({
    where: {
      ...(filters.status === "ALL" ? {} : { status: filters.status }),
      ...(filters.priority === "ALL" ? {} : { priority: filters.priority }),
      ...(filters.category === "ALL" ? {} : { category: filters.category }),
      ...(filters.clinicId ? { clinicId: filters.clinicId } : {}),
      ...(filters.ticketId ? { id: filters.ticketId } : {}),
    },
    orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
    take: PAGE_SIZE + 1,
    skip: (page - 1) * PAGE_SIZE,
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
        where: { senderRole: "OPERATOR" },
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
  return {
    rows: rows.slice(0, PAGE_SIZE),
    page,
    hasNext: rows.length > PAGE_SIZE && page < MAX_PAGE,
  };
}
