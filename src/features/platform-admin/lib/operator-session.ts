import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { prisma } from "@/lib/db/prisma";
import { getSupabasePublicEnvironment } from "@/lib/supabase/config";

import {
  operatorDestination,
  operatorFactorState,
  platformAdminIds,
  verifiedOperatorIdentity,
} from "./authorization";
import { operatorCookie } from "./operator-cookie";
import { supportOperatorIds } from "./support-queue";

export async function createOperatorClient(writable = false) {
  const jar = await cookies();
  const env = getSupabasePublicEnvironment();
  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookieOptions: operatorCookie,
      cookies: {
        getAll: () => jar.getAll(),
        setAll(values) {
          // The proxy handles refresh during server rendering.
          if (!writable) return;
          for (const { name, value, options } of values)
            jar.set(name, value, options);
        },
      },
    },
  );
}

export async function hasActiveClinicMembership(userId: string) {
  return Boolean(
    await prisma.clinicMembership.findFirst({
      where: { userId, active: true, revokedAt: null },
      select: { userId: true },
    }),
  );
}

// This preflight can select a second factor or a fixed landing page only.
// Every protected loader still requires AAL2, operation permission and audit.
export async function readOperatorSession(
  client: Awaited<ReturnType<typeof createOperatorClient>>,
) {
  const ids = platformAdminIds(process.env);
  if (!ids.length) return null;
  const identity = await client.auth.getUser();
  const user = identity.data.user;
  if (identity.error || !user || !ids.includes(user.id)) return null;
  const token = await client.auth.getClaims();
  if (token.error) return null;
  const actor = verifiedOperatorIdentity(ids, user, token.data?.claims ?? null);
  if (!actor) return null;
  const [grant, clinicMember] = await Promise.all([
    prisma.platformOperatorGrant.findUnique({
      where: { userId: actor.userId },
      select: { userId: true, role: true, revokedAt: true },
    }),
    hasActiveClinicMembership(actor.userId),
  ]);
  const destination = operatorDestination(
    actor.userId,
    grant,
    clinicMember,
    supportOperatorIds(process.env),
  );
  if (!destination) return null;
  const factors = operatorFactorState(user.factors ?? []);
  if (!factors) return null;
  return { ...actor, destination, factors };
}
