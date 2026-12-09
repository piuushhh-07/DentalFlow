import "server-only";

import { prisma } from "@/lib/db/prisma";

import { readPlatformOverview } from "./overview-repository";
import { requirePlatformAdmin } from "./server-auth";

export async function loadPlatformOverview() {
  await requirePlatformAdmin("VIEW_OVERVIEW");
  return readPlatformOverview(prisma);
}
