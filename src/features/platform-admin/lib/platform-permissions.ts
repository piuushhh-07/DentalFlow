import type { PrismaClient } from "@prisma/client";

export type PlatformPermission =
  | "VIEW_OVERVIEW"
  | "VIEW_CLINIC_DIRECTORY"
  | "VIEW_RECORDED_RECEIPTS";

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
    grant.role === "VIEWER" &&
    grant.revokedAt === null &&
    (permission === "VIEW_OVERVIEW" ||
      permission === "VIEW_CLINIC_DIRECTORY" ||
      permission === "VIEW_RECORDED_RECEIPTS")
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
