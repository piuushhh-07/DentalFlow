import "server-only";

import { notFound } from "next/navigation";

import { prisma } from "@/lib/db/prisma";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { authorizePlatformAdmin, platformAdminIds } from "./authorization";
import {
  hasPlatformPermission,
  type PlatformPermission,
} from "./platform-permissions";

async function verifiedPlatformAdmin(permission: PlatformPermission) {
  const ids = platformAdminIds(process.env);
  if (ids.length === 0) return null;

  try {
    const supabase = await createSupabaseServerClient();
    const identity = await supabase.auth.getUser();
    if (identity.error || !identity.data.user) return null;

    // Verify the assurance level on a signed token, not on caller metadata.
    // The subject must match the independently verified Auth user.
    const token = await supabase.auth.getClaims();
    if (token.error || !token.data?.claims) return null;

    const admin = authorizePlatformAdmin(
      ids,
      identity.data.user,
      token.data.claims,
    );
    if (!admin) return null;
    const permitted = await hasPlatformPermission(
      prisma,
      admin.userId,
      permission,
    );
    return permitted ? admin : null;
  } catch {
    return null;
  }
}

export async function requirePlatformAdmin(permission: PlatformPermission) {
  const admin = await verifiedPlatformAdmin(permission);
  if (!admin) notFound();
  return admin;
}
