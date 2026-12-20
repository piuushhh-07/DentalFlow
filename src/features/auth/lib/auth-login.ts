import { AuthApiError, AuthError, type User } from "@supabase/supabase-js";

// Only a Supabase-verified non-anonymous email identity can enter a private
// workspace or activate an invitation. Provider configuration alone is not
// an authorization boundary.
export function confirmedEmailIdentity(
  user: User | null,
): user is User & { email: string } {
  if (!user || user.is_anonymous === true || !user.email?.trim()) return false;
  const confirmedAt = Date.parse(user.email_confirmed_at ?? "");
  return Number.isFinite(confirmedAt) && confirmedAt <= Date.now();
}

type LoginRejection = "credentials" | "unconfirmed" | "unavailable";
export type SignInFailureCode = LoginRejection | "rate-limited";

export type SignInProfilePersistenceResult =
  | Readonly<{ status: "saved" }>
  | Readonly<{
      status: "failed";
      persistenceError: unknown;
      cleanupError: unknown | null;
    }>;

export async function persistSignInProfile(
  persist: () => Promise<unknown>,
  clearSession: () => Promise<unknown>,
): Promise<SignInProfilePersistenceResult> {
  try {
    await persist();
    return { status: "saved" };
  } catch (persistenceError) {
    try {
      const cleanupError = await clearSession();
      return { status: "failed", persistenceError, cleanupError };
    } catch (cleanupError) {
      return { status: "failed", persistenceError, cleanupError };
    }
  }
}

export async function completeVerifiedCallback(
  verify: () => Promise<{ data: { user: User | null }; error: unknown }>,
  persist: (user: User, email: string) => Promise<unknown>,
  clearSession: () => Promise<unknown>,
): Promise<
  | Readonly<{ status: "saved" }>
  | (Extract<SignInProfilePersistenceResult, { status: "failed" }> & {
      stage: "verification" | "database";
    })
> {
  let stage: "verification" | "database" = "verification";
  const persistVerifiedUser = async () => {
    const { data, error } = await verify();
    const user = data.user;
    if (error || !confirmedEmailIdentity(user)) {
      throw error ?? new Error("Callback did not verify a confirmed user.");
    }
    stage = "database";
    await persist(user, user.email);
  };
  const result = await persistSignInProfile(persistVerifiedUser, clearSession);
  return result.status === "saved" ? result : { ...result, stage };
}

export function classifySignInResult(
  user: User | null,
  error: unknown,
): "success" | SignInFailureCode {
  if (!error && user) {
    return confirmedEmailIdentity(user) ? "success" : "unconfirmed";
  }

  const isRateLimited =
    error instanceof AuthApiError &&
    (error.status === 429 || error.code === "over_request_rate_limit");
  if (isRateLimited) {
    return "rate-limited";
  }

  if (error instanceof AuthApiError && error.code === "invalid_credentials") {
    return "credentials";
  }

  if (error instanceof AuthApiError && error.code === "email_not_confirmed") {
    return "unconfirmed";
  }

  return "unavailable";
}

const safeAuthErrorCodes = new Set([
  "invalid_credentials",
  "email_not_confirmed",
  "unexpected_failure",
  "over_request_rate_limit",
  "over_email_send_rate_limit",
  "request_timeout",
  "session_not_found",
  "refresh_token_not_found",
  "weak_password",
]);

export function getSafeAuthErrorMetadata(error: unknown) {
  if (error instanceof AuthError) {
    const code =
      error.code && safeAuthErrorCodes.has(error.code) ? error.code : "none";
    const status = error.status;
    return {
      name: error instanceof AuthApiError ? "AuthApiError" : "AuthError",
      code,
      status:
        typeof status === "number" &&
        Number.isInteger(status) &&
        status >= 100 &&
        status <= 599
          ? status
          : "none",
    };
  }

  return {
    name:
      error instanceof TypeError
        ? "TypeError"
        : error instanceof Error
          ? "Error"
          : "UnknownError",
    code: "none",
    status: "none",
  };
}

const safeIdentifierPattern = /^[A-Za-z_][A-Za-z0-9_.$-]{0,127}$/;
const nestedAdapterKeys = [
  "driverAdapterError",
  "cause",
  "originalError",
  "meta",
];

function isSafeIdentifier(value: unknown): value is string {
  return typeof value === "string" && safeIdentifierPattern.test(value);
}

function findSafeAdapterDetails(
  value: unknown,
  depth = 0,
): { constraint?: string; fields?: string[] } {
  if (depth > 4 || typeof value !== "object" || value === null) {
    return {};
  }

  const record = value as Record<string, unknown>;
  const details: { constraint?: string; fields?: string[] } = {};

  for (const key of ["constraint", "constraint_name", "constraintName"]) {
    if (isSafeIdentifier(record[key])) {
      details.constraint = record[key];
      break;
    }
  }

  for (const key of ["fields", "columns", "target"]) {
    const candidate = record[key];
    const fields = Array.isArray(candidate)
      ? candidate.every(isSafeIdentifier)
        ? candidate.filter(isSafeIdentifier)
        : []
      : isSafeIdentifier(candidate)
        ? [candidate]
        : [];

    if (fields.length > 0) {
      details.fields = fields;
      break;
    }
  }

  for (const key of nestedAdapterKeys) {
    const nested = findSafeAdapterDetails(record[key], depth + 1);
    if (!details.constraint && nested.constraint) {
      details.constraint = nested.constraint;
    }
    if (!details.fields && nested.fields) {
      details.fields = nested.fields;
    }
  }

  return details;
}

export function getSafeDatabaseErrorMetadata(error: unknown) {
  if (typeof error !== "object" || error === null) {
    return { name: "UnknownError", code: "none", target: [] as string[] };
  }

  const candidate = error as {
    code?: unknown;
    meta?: { target?: unknown; driverAdapterError?: unknown };
  };
  const target = Array.isArray(candidate.meta?.target)
    ? candidate.meta.target.filter(isSafeIdentifier)
    : [];
  const adapterDetails = findSafeAdapterDetails(
    candidate.meta?.driverAdapterError,
  );

  return {
    name:
      error instanceof TypeError
        ? "TypeError"
        : error instanceof Error
          ? "Error"
          : "UnknownError",
    code:
      typeof candidate.code === "string" &&
      /^(?:P\d{4}|[0-9A-Z]{5})$/.test(candidate.code)
        ? candidate.code
        : "none",
    target,
    ...adapterDetails,
  };
}
