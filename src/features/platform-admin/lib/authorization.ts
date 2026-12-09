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

export function authorizePlatformAdmin(
  ids: readonly string[],
  user: VerifiedIdentity | null,
  claims: VerifiedClaims | null,
) {
  if (
    !user ||
    !userIdSchema.safeParse(user.id).success ||
    !ids.includes(user.id) ||
    !user.email_confirmed_at ||
    user.is_anonymous !== false ||
    !claims ||
    claims.sub !== user.id ||
    claims.aal !== "aal2" ||
    claims.role !== "authenticated" ||
    claims.is_anonymous !== false
  ) {
    return null;
  }
  return { userId: user.id, role: "PLATFORM_ADMIN" as const };
}
