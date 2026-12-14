import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";
import {
  createOperatorClient,
  hasActiveClinicMembership,
} from "./operator-session";

import { recordPlatformAccess } from "./access-audit";
import { authorizePlatformAdmin, platformAdminIds } from "./authorization";
import {
  hasPlatformPermission,
  type PlatformPermission,
} from "./platform-permissions";

async function verifiedPlatformAdmin(
  permission: PlatformPermission,
  additionalIds?: readonly string[],
) {
  const ids = platformAdminIds(process.env);
  if (ids.length === 0) return null;

  const supabase = await createOperatorClient();
  const identity = await supabase.auth.getUser();
  if (identity.error || !identity.data.user) return null;
  const actorUserId = identity.data.user.id;
  // Do not persist anonymous or arbitrary non-operator requests.
  if (!ids.includes(actorUserId)) return null;

  try {
    const token = await supabase.auth.getClaims();
    const admin = authorizePlatformAdmin(
      ids,
      identity.data.user,
      token.error ? null : (token.data?.claims ?? null),
    );
    if (
      !admin ||
      (additionalIds && !additionalIds.includes(actorUserId)) ||
      (await hasActiveClinicMembership(actorUserId))
    ) {
      return { actorUserId, admin: null };
    }
    const permitted = await hasPlatformPermission(
      prisma,
      admin.userId,
      permission,
    );
    return { actorUserId, admin: permitted ? admin : null };
  } catch {
    return { actorUserId, admin: null };
  }
}

export async function requirePlatformAdmin(
  permission: PlatformPermission,
  additionalIds?: readonly string[],
) {
  const result = await verifiedPlatformAdmin(permission, additionalIds).catch(
    () => null,
  );
  if (!result) notFound();

  // An audit insert must succeed before protected data can be read.
  // AUTHORIZED means the access gate passed, not that a report was delivered.
  await recordPlatformAccess(
    prisma,
    result.actorUserId,
    permission,
    result.admin ? "AUTHORIZED" : "DENIED",
  );
  if (!result.admin) notFound();
  return result.admin;
}
