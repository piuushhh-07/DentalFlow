import "server-only";

import { notFound } from "next/navigation";

import { createSupabaseServerClient } from "@/lib/supabase/server";

import { authorizePlatformAdmin, platformAdminIds } from "./authorization";

async function verifiedPlatformAdmin() {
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

    return authorizePlatformAdmin(ids, identity.data.user, token.data.claims);
  } catch {
    return null;
  }
}

export async function requirePlatformAdmin() {
  const admin = await verifiedPlatformAdmin();
  if (!admin) notFound();
  return admin;
}
