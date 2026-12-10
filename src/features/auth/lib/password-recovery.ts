import { z } from "zod";

import { newPasswordSchema } from "./password-policy";

export function recoveryUrl(env: Record<string, string | undefined>) {
  if (env.DENTALFLOW_PASSWORD_RECOVERY_ENABLED !== "true") return null;
  try {
    const url = new URL(env.NEXT_PUBLIC_SITE_URL ?? "");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return new URL("/reset-password", url.origin).toString();
  } catch {
    return null;
  }
}

export const recoveryTokenSchema = z.string().regex(/^[a-zA-Z0-9_-]{32,256}$/);

export const resetPasswordSchema = newPasswordSchema.safeExtend({
  token: recoveryTokenSchema,
});

type RecoveryOperations = {
  verify: (token: string) => Promise<boolean>;
  update: (password: string) => Promise<boolean>;
  revoke: () => Promise<boolean>;
};

export async function completePasswordRecovery(
  operations: RecoveryOperations,
  token: string,
  password: string,
) {
  let verified = false;
  let updated = false;
  let revoked = false;
  try {
    verified = await operations.verify(token);
    if (verified) updated = await operations.update(password);
  } catch {
    // Do not expose provider details or recovery tokens.
  } finally {
    if (verified) {
      try {
        revoked = await operations.revoke();
      } catch {
        revoked = false;
      }
    }
  }
  if (!updated) return "invalid";
  return revoked ? "reset" : "reset-review";
}
