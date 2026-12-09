import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";

import {
  clinicDirectoryFilters,
  readClinicDirectory,
} from "./clinic-directory";
import { requirePlatformAdmin } from "./server-auth";

export async function loadClinicDirectory(
  filters: ReturnType<typeof clinicDirectoryFilters>,
) {
  if (process.env.DENTALFLOW_PLATFORM_CLINIC_DIRECTORY_ENABLED !== "true") {
    notFound();
  }
  await requirePlatformAdmin("VIEW_CLINIC_DIRECTORY");
  return readClinicDirectory(prisma, filters);
}
