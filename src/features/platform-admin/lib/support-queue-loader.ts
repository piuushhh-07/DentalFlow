import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";

import { requirePlatformAdmin } from "./server-auth";
import {
  readSupportQueue,
  supportOperatorIds,
  supportQueueFilters,
} from "./support-queue";

export async function loadSupportQueue(values: Record<string, unknown>) {
  const ids = supportOperatorIds(process.env);
  if (!ids.length) notFound();
  await requirePlatformAdmin("VIEW_SUPPORT_QUEUE", ids);
  let filters;
  try {
    filters = supportQueueFilters(values);
  } catch {
    notFound();
  }
  return { filters, rows: await readSupportQueue(prisma, filters) };
}
