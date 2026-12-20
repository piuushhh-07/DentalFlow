import assert from "node:assert/strict";
import test from "node:test";

import { AuthApiError, type User } from "@supabase/supabase-js";

import {
  classifySignInResult,
  completeVerifiedCallback,
  getSafeAuthErrorMetadata,
  getSafeDatabaseErrorMetadata,
  persistSignInProfile,
} from "@/features/auth/lib/auth-login";

const authenticatedUser: User = {
  id: "10000000-0000-4000-8000-000000000001",
  app_metadata: {},
  user_metadata: {},
  aud: "authenticated",
  created_at: "2026-01-01T00:00:00.000Z",
};

test("classifies rejected credentials distinctly", () => {
  const error = new AuthApiError(
    "Invalid login credentials",
    400,
    "invalid_credentials",
  );

  assert.equal(classifySignInResult(null, error), "credentials");
});

test("classifies confirmed-user requirement separately", () => {
  const error = new AuthApiError(
    "Email not confirmed",
    400,
    "email_not_confirmed",
  );

  assert.equal(classifySignInResult(null, error), "unconfirmed");
});

test("accepts only a successful result containing an authenticated user", () => {
  assert.equal(classifySignInResult(confirmedCallbackUser, null), "success");
  assert.equal(classifySignInResult(authenticatedUser, null), "unconfirmed");
  assert.equal(classifySignInResult(null, null), "unavailable");
});

test("keeps unexpected auth and network failures out of the credential category", () => {
  const authError = new AuthApiError(
    "Authentication service unavailable",
    503,
    "unexpected_failure",
  );
  const networkError = new TypeError("Network request failed");

  assert.equal(classifySignInResult(null, authError), "unavailable");
  assert.equal(classifySignInResult(null, networkError), "unavailable");
});

test("exposes only safe auth error metadata for server diagnostics", () => {
  const error = new AuthApiError(
    "Sensitive provider response should not be logged",
    401,
    "invalid_credentials",
  );

  assert.deepEqual(getSafeAuthErrorMetadata(error), {
    name: "AuthApiError",
    code: "invalid_credentials",
    status: 401,
  });
  assert.deepEqual(getSafeAuthErrorMetadata(new TypeError("secret text")), {
    name: "TypeError",
    code: "none",
    status: "none",
  });
});

test("exposes only safe Prisma constraint metadata without values", () => {
  const error = Object.assign(new Error("do not log this"), {
    code: "P2002",
    meta: { target: ["normalizedEmail"] },
  });

  assert.deepEqual(getSafeDatabaseErrorMetadata(error), {
    name: "Error",
    code: "P2002",
    target: ["normalizedEmail"],
  });
  assert.deepEqual(
    getSafeDatabaseErrorMetadata(new TypeError("sensitive message")),
    { name: "TypeError", code: "none", target: [] },
  );
});

test("extracts safe nested PostgreSQL adapter constraint metadata", () => {
  const error = Object.assign(new Error("must not be logged"), {
    code: "P2002",
    meta: {
      driverAdapterError: {
        cause: {
          constraint: "user_profiles_normalizedEmail_key",
          fields: ["normalizedEmail"],
          message: "contains private row values",
          detail: "private detail",
        },
      },
    },
  });

  assert.deepEqual(getSafeDatabaseErrorMetadata(error), {
    name: "Error",
    code: "P2002",
    target: [],
    constraint: "user_profiles_normalizedEmail_key",
    fields: ["normalizedEmail"],
  });
});

test("ignores unsafe adapter metadata and arbitrary error details", () => {
  const error = Object.assign(new Error("private message"), {
    code: "P2002",
    meta: {
      driverAdapterError: {
        cause: {
          constraint: "email = private@example.com",
          fields: ["normalizedEmail", "private@example.com"],
          message: "private message",
        },
      },
    },
  });

  assert.deepEqual(getSafeDatabaseErrorMetadata(error), {
    name: "Error",
    code: "P2002",
    target: [],
  });
});

test("clears a newly authenticated session when profile persistence fails", async () => {
  const persistenceError = new Error("synthetic database outage");
  let cleanupCalls = 0;
  const result = await persistSignInProfile(
    async () => {
      throw persistenceError;
    },
    async () => {
      cleanupCalls += 1;
      return null;
    },
  );

  assert.deepEqual(result, {
    status: "failed",
    persistenceError,
    cleanupError: null,
  });
  assert.equal(cleanupCalls, 1);
});

test("preserves a failed session cleanup result for explicit handling", async () => {
  const persistenceError = new Error("synthetic database outage");
  const cleanupError = new Error("synthetic sign-out outage");
  const result = await persistSignInProfile(
    async () => {
      throw persistenceError;
    },
    async () => cleanupError,
  );

  assert.deepEqual(result, {
    status: "failed",
    persistenceError,
    cleanupError,
  });
});

test("does not clear a session when profile persistence succeeds", async () => {
  let cleanupCalls = 0;
  const result = await persistSignInProfile(
    async () => undefined,
    async () => {
      cleanupCalls += 1;
      return null;
    },
  );

  assert.deepEqual(result, { status: "saved" });
  assert.equal(cleanupCalls, 0);
});

test("redacts unrecognized auth names, codes and invalid status values", () => {
  const error = new AuthApiError("private message", 401, "invalid_credentials");
  Object.assign(error, {
    name: "private@example.com",
    code: "private@example.com",
    status: 999,
  });

  assert.deepEqual(getSafeAuthErrorMetadata(error), {
    name: "AuthApiError",
    code: "none",
    status: "none",
  });
  const unexpected = Object.assign(new Error("private message"), {
    name: "private@example.com",
  });
  assert.deepEqual(getSafeAuthErrorMetadata(unexpected), {
    name: "Error",
    code: "none",
    status: "none",
  });
});

test("preserves recognized rate-limit metadata without provider messages", () => {
  const error = new AuthApiError(
    "Private provider response",
    429,
    "over_request_rate_limit",
  );
  assert.deepEqual(getSafeAuthErrorMetadata(error), {
    name: "AuthApiError",
    code: "over_request_rate_limit",
    status: 429,
  });
});

const confirmedCallbackUser: User = {
  ...authenticatedUser,
  email: "synthetic@example.com",
  email_confirmed_at: "2026-01-01T00:00:00.000Z",
};

test("callback clears the session when the verified user is unconfirmed", async () => {
  let cleaned = 0;
  let persisted = 0;
  const result = await completeVerifiedCallback(
    async () => ({ data: { user: authenticatedUser }, error: null }),
    async () => {
      persisted += 1;
    },
    async () => {
      cleaned += 1;
      return null;
    },
  );
  assert.equal(result.status, "failed");
  if (result.status === "failed") {
    assert.equal(result.stage, "verification");
    assert.equal(result.cleanupError, null);
  }
  assert.equal(cleaned, 1);
  assert.equal(persisted, 0);
});

test("callback reports database and cleanup failures without success", async () => {
  const persistenceError = new Error("synthetic storage failure");
  const cleanupError = new Error("synthetic cleanup failure");
  const result = await completeVerifiedCallback(
    async () => ({ data: { user: confirmedCallbackUser }, error: null }),
    async () => {
      throw persistenceError;
    },
    async () => {
      throw cleanupError;
    },
  );
  assert.deepEqual(result, {
    status: "failed",
    stage: "database",
    persistenceError,
    cleanupError,
  });
});

test("successful confirmed callback preserves its session", async () => {
  let cleaned = 0;
  const result = await completeVerifiedCallback(
    async () => ({ data: { user: confirmedCallbackUser }, error: null }),
    async (user, email) => {
      assert.equal(user.id, confirmedCallbackUser.id);
      assert.equal(email, confirmedCallbackUser.email);
    },
    async () => {
      cleaned += 1;
      return null;
    },
  );
  assert.deepEqual(result, { status: "saved" });
  assert.equal(cleaned, 0);
});

test("classifies provider rate limits", () => {
  const code = "over_request_rate_limit";
  const throttled = new AuthApiError("Private", 429, code);
  const statusOnly = new AuthApiError("Private", 429, "unexpected_failure");
  const codeOnly = new AuthApiError("Private", 400, code);
  const untrusted = { status: 429, code };

  assert.equal(classifySignInResult(null, throttled), "rate-limited");
  assert.equal(classifySignInResult(null, statusOnly), "rate-limited");
  assert.equal(classifySignInResult(null, codeOnly), "rate-limited");
  assert.equal(classifySignInResult(null, untrusted), "unavailable");
});

test("callback rejects a confirmed user returned with a verification error", async () => {
  const error = new Error("Synthetic verification failure");
  let cleaned = 0;
  let persisted = 0;
  const result = await completeVerifiedCallback(
    async () => ({ data: { user: confirmedCallbackUser }, error }),
    async () => {
      persisted += 1;
    },
    async () => {
      cleaned += 1;
      return null;
    },
  );

  assert.deepEqual(result, {
    status: "failed",
    stage: "verification",
    persistenceError: error,
    cleanupError: null,
  });
  assert.equal(cleaned, 1);
  assert.equal(persisted, 0);
});

test("rejects anonymous, malformed and future email confirmation on sign-in and callback", async () => {
  for (const user of [
    { ...confirmedCallbackUser, is_anonymous: true },
    { ...confirmedCallbackUser, email: " " },
    { ...confirmedCallbackUser, email_confirmed_at: "invalid" },
    { ...confirmedCallbackUser, email_confirmed_at: "2999-01-01T00:00:00Z" },
  ]) {
    assert.equal(classifySignInResult(user, null), "unconfirmed");
    let cleared = 0;
    const result = await completeVerifiedCallback(
      async () => ({ data: { user }, error: null }),
      async () => assert.fail("unverified callback must not persist a profile"),
      async () => {
        cleared += 1;
        return null;
      },
    );
    assert.equal(result.status, "failed");
    assert.equal(cleared, 1);
  }
});

test("redacts arbitrary database error names and codes", () => {
  const error = Object.assign(new Error("private message"), {
    name: "private@example.com",
    code: "private@example.com",
  });
  assert.deepEqual(getSafeDatabaseErrorMetadata(error), {
    name: "Error",
    code: "none",
    target: [],
  });
});
