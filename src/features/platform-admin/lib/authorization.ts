import { z } from "zod";

type Environment = Record<string, string | undefined>;

const userIdSchema = z.string().uuid();

export function platformAdminIds(env: Environment): readonly string[] {
  if (env.DENTALFLOW_PLATFORM_ADMIN_ENABLED !== "true") return [];
  const values = (env.DENTALFLOW_PLATFORM_ADMIN_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim());
  if (!values.every((value) => userIdSchema.safeParse(value).success)) {
    return [];
  }
  return Array.from(new Set(values));
}

type VerifiedIdentity = {
  id: string;
  email_confirmed_at?: string | null;
  is_anonymous?: boolean;
};

type VerifiedClaims = {
  sub?: unknown;
  aal?: unknown;
  role?: unknown;
  is_anonymous?: unknown;
};

export function verifiedOperatorIdentity(
  ids: readonly string[],
  user: VerifiedIdentity | null,
  claims: VerifiedClaims | null,
) {
  if (
    !user ||
    !userIdSchema.safeParse(user.id).success ||
    !ids.includes(user.id) ||
    !user.email_confirmed_at ||
    !Number.isFinite(Date.parse(user.email_confirmed_at)) ||
    Date.parse(user.email_confirmed_at) > Date.now() ||
    user.is_anonymous !== false ||
    !claims ||
    claims.sub !== user.id ||
    (claims.aal !== "aal1" && claims.aal !== "aal2") ||
    claims.role !== "authenticated" ||
    claims.is_anonymous !== false
  ) {
    return null;
  }
  return { userId: user.id, aal: claims.aal };
}

export function authorizePlatformAdmin(
  ids: readonly string[],
  user: VerifiedIdentity | null,
  claims: VerifiedClaims | null,
) {
  const actor = verifiedOperatorIdentity(ids, user, claims);
  if (actor?.aal !== "aal2") return null;
  return { userId: actor.userId, role: "PLATFORM_ADMIN" as const };
}

type Factor = Readonly<{ id: string; factor_type: string; status: string }>;

export function operatorFactorState(factors: readonly Factor[]) {
  if (new Set(factors.map((factor) => factor.id)).size !== factors.length) {
    return null;
  }
  const verified = factors.filter((f) => f.status === "verified");
  const authenticators = verified.filter(
    (f) => f.factor_type === "totp" && userIdSchema.safeParse(f.id).success,
  );
  if (authenticators.length)
    return { step: "challenge" as const, ids: authenticators.map((f) => f.id) };
  if (verified.length || factors.some((f) => f.status !== "unverified"))
    return null;
  return {
    step: "enroll" as const,
    ids: factors
      .filter(
        (f) => f.factor_type === "totp" && userIdSchema.safeParse(f.id).success,
      )
      .map((f) => f.id),
  };
}

export function operatorDestination(
  userId: string,
  grant: { userId: string; role: string; revokedAt: Date | null } | null,
  hasClinicAccess: boolean,
  supportIds: readonly string[],
) {
  if (
    hasClinicAccess ||
    !grant ||
    grant.revokedAt !== null ||
    grant.userId !== userId
  )
    return null;
  if (grant.role === "VIEWER") return "/platform-admin";
  if (grant.role === "SUPPORT_AGENT" && supportIds.includes(userId))
    return "/platform-admin/support";
  return null;
}
