import { z } from "zod";

// Recovery tokens belong exclusively to the isolated POST reset flow. Do not
// consume them as sign-in OTPs when a user or link scanner visits a GET callback.
const signInOtpTypeSchema = z.enum([
  "signup",
  "invite",
  "magiclink",
  "email_change",
  "email",
]);

export type SignInCallback =
  | { kind: "code"; code: string }
  | {
      kind: "otp";
      tokenHash: string;
      type: z.infer<typeof signInOtpTypeSchema>;
    };

export function parseSignInCallback(
  params: URLSearchParams,
): SignInCallback | null {
  for (const key of ["code", "token_hash", "type"]) {
    if (params.getAll(key).length > 1) return null;
  }
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const otpType = signInOtpTypeSchema.safeParse(type);

  if (type !== null && !otpType.success) return null;

  if (code && tokenHash === null) return { kind: "code", code };
  if (code === null && tokenHash && otpType.success) {
    return { kind: "otp", tokenHash, type: otpType.data };
  }
  return null;
}

// Current Supabase Auth SDK releases report recovery as redirectType on
// PKCE exchange data. Do not admit such a session to the workspace.
export function isRecoveryCallbackExchange(data: object): boolean {
  return "redirectType" in data && data.redirectType === "recovery";
}
