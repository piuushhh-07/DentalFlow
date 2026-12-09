import type { PrismaClient } from "@prisma/client";

import type { PlatformPermission } from "./platform-permissions";

type AccessOutcome = "AUTHORIZED" | "DENIED";

export async function recordPlatformAccess(
  db: Pick<PrismaClient, "platformOperatorAudit">,
  actorUserId: string,
  permission: PlatformPermission,
  outcome: AccessOutcome,
) {
  await db.platformOperatorAudit.create({
    data: { actorUserId, permission, outcome },
    select: { id: true },
  });
}
