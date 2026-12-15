import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";

import {
  clinicDirectoryFilters,
  readClinicDirectory,
} from "./clinic-directory";
import { clinicAccessOperatorIds } from "./clinic-access";
import { clinicFeatureFlagOperatorIds } from "./clinic-feature-flags";
import { requirePlatformAdmin } from "./server-auth";

export async function loadClinicDirectory(
  filters: ReturnType<typeof clinicDirectoryFilters>,
) {
  if (process.env.DENTALFLOW_PLATFORM_CLINIC_DIRECTORY_ENABLED !== "true") {
    notFound();
  }
  const operator = await requirePlatformAdmin("VIEW_CLINIC_DIRECTORY");
  const canManageFeatureFlags = clinicFeatureFlagOperatorIds(
    process.env,
  ).includes(operator.userId);
  const directory = await readClinicDirectory(
    prisma,
    filters,
    canManageFeatureFlags,
  );
  return {
    ...directory,
    canManageAccess: clinicAccessOperatorIds(process.env).includes(
      operator.userId,
    ),
    canManageFeatureFlags,
  };
}
