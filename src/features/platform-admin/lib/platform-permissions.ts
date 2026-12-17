import type { PrismaClient } from "@prisma/client";

const platformPermissions = [
  "VIEW_OVERVIEW",
  "VIEW_CLINIC_DIRECTORY",
  "EXPORT_CLINIC_DIRECTORY",
  "VIEW_RECORDED_RECEIPTS",
  "VIEW_AUDIT_HISTORY",
  "VIEW_SUPPORT_QUEUE",
  "UPDATE_SUPPORT_TICKET",
  "MANAGE_CLINIC_ACCESS",
  "MANAGE_FEATURE_FLAGS",
  "VIEW_PLATFORM_CAMPAIGNS",
  "MANAGE_PLATFORM_CAMPAIGNS",
] as const;

export type PlatformPermission = (typeof platformPermissions)[number];

export function permitsPlatformOperation(
  userId: string,
  grant: {
    userId: string;
    role: string;
    revokedAt: Date | null;
  } | null,
  permission: PlatformPermission,
): boolean {
  return (
    grant !== null &&
    grant.userId === userId &&
    grant.revokedAt === null &&
    platformPermissions.includes(permission) &&
    (permission === "VIEW_SUPPORT_QUEUE" ||
    permission === "UPDATE_SUPPORT_TICKET"
      ? grant.role === "SUPPORT_AGENT"
      : grant.role === "VIEWER")
  );
}

export async function hasPlatformPermission(
  db: Pick<PrismaClient, "platformOperatorGrant">,
  userId: string,
  permission: PlatformPermission,
) {
  const grant = await db.platformOperatorGrant.findUnique({
    where: { userId },
    select: { userId: true, role: true, revokedAt: true },
  });
  return permitsPlatformOperation(userId, grant, permission);
}
