import assert from "node:assert/strict";
import test from "node:test";
import type { Session, User } from "@supabase/supabase-js";

import { completeSignInCallback } from "./auth-callback";
import { createDeferredAuthCookies } from "./deferred-auth-cookies";

const user: User = {
  id: "10000000-0000-4000-8000-000000000001",
  app_metadata: {},
  user_metadata: {},
  aud: "authenticated",
  created_at: "2026-01-01T00:00:00Z",
  email: "fixture@example.test",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  is_anonymous: false,
};
const session: Session = {
  access_token: "fixture-access-token",
  refresh_token: "fixture-refresh-token",
  token_type: "bearer",
  expires_in: 300,
  user,
};
const codeCallback = { kind: "code", code: "fixture" } as const;
const otpCallback = {
  kind: "otp",
  tokenHash: "fixture",
  type: "signup",
} as const;

function fixture() {
  const calls: string[] = [];
  const cookies = createDeferredAuthCookies([
    { name: "pkce", value: "fixture-verifier" },
    { name: "auth", value: "previous-session" },
  ]);
  const sent: string[] = [];
  const issueSession = () => {
    cookies.setAll(
      [
        { name: "pkce", value: "", options: { maxAge: 0 } },
        { name: "auth", value: "new-session", options: { httpOnly: true } },
      ],
      { "Cache-Control": "private, no-store" },
    );
    return { data: { session, user }, error: null };
  };
  const operations = {
    exchangeCode: async (code: string) => {
      calls.push(`code:${code}`);
      return issueSession();
    },
    verifyOtp: async (token: string, type: string) => {
      calls.push(`otp:${token}:${type}`);
      return issueSession();
    },
    verifyUser: async () => {
      calls.push("verify");
      return { data: { user }, error: null };
    },
    persist: async (verified: User, email: string) => {
      assert.equal(verified.id, user.id);
      assert.equal(email, user.email);
      calls.push("persist");
    },
    clearSession: async () => {
      calls.push("clear");
      return null;
    },
  };
  const publish = () =>
    cookies.publish(
      ({ name, value }) => sent.push(`${name}:${value}`),
      (name, value) => sent.push(`${name}:${value}`),
    );
  return { calls, operations, cookies, sent, publish, issueSession };
}

test("normal code and sign-up OTP callbacks verify and persist before publishing cookies", async () => {
  for (const [callback, firstCall] of [
    [codeCallback, "code:fixture"],
    [otpCallback, "otp:fixture:signup"],
  ] as const) {
    const f = fixture();
    const result = await completeSignInCallback(callback, f.operations);
    assert.equal(result.status, "saved");
    assert.deepEqual(f.calls, [firstCall, "verify", "persist"]);
    assert.deepEqual(f.sent, []);
    assert.deepEqual(f.cookies.getAll(), [
      { name: "auth", value: "new-session" },
    ]);
    f.publish();
    assert.deepEqual(f.sent, [
      "pkce:",
      "auth:new-session",
      "Cache-Control:private, no-store",
    ]);
  }
});

test("provider-marked password recovery never reaches application verification or persistence even if revoke fails", async () => {
  const f = fixture();
  const result = await completeSignInCallback(codeCallback, {
    ...f.operations,
    exchangeCode: async () => ({
      ...f.issueSession(),
      data: { session, user, redirectType: "recovery" },
    }),
    clearSession: async () => {
      f.calls.push("clear");
      throw Error("fixture provider unavailable");
    },
  });
  assert.equal(result.status, "failed");
  assert.ok(result.status === "failed" && result.cleanupError instanceof Error);
  assert.deepEqual(f.calls, ["clear"]);
  assert.deepEqual(f.sent, []);
});

test("missing fresh session or identity mismatch fails before admitting an existing browser user", async () => {
  const f = fixture();
  const result = await completeSignInCallback(codeCallback, {
    ...f.operations,
    exchangeCode: async () => ({ data: { session: null, user }, error: null }),
  });
  assert.equal(result.status, "failed");
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.sent, []);

  const other = fixture();
  const mismatch = await completeSignInCallback(codeCallback, {
    ...other.operations,
    verifyUser: async () => ({
      data: { user: { ...user, id: "other-user" } },
      error: null,
    }),
  });
  assert.equal(mismatch.status, "failed");
  assert.deepEqual(other.calls, ["code:fixture", "clear"]);
  assert.deepEqual(other.sent, []);
});

test("unconfirmed identity and failed profile persistence never publish the session", async () => {
  const f = fixture();
  const rejected = await completeSignInCallback(codeCallback, {
    ...f.operations,
    verifyUser: async () => ({
      data: { user: { ...user, email_confirmed_at: undefined } },
      error: null,
    }),
  });
  assert.equal(rejected.status, "failed");
  assert.deepEqual(f.calls, ["code:fixture", "clear"]);
  assert.deepEqual(f.sent, []);

  const other = fixture();
  const failed = await completeSignInCallback(codeCallback, {
    ...other.operations,
    persist: async () => {
      throw Error("fixture persistence failure");
    },
  });
  assert.equal(failed.status, "failed");
  assert.ok(failed.status === "failed" && failed.stage === "database");
  assert.deepEqual(other.calls, ["code:fixture", "verify", "clear"]);
  assert.deepEqual(other.sent, []);
});

test("deferred cookie adapter retains final update and original cache headers across refreshes", () => {
  const f = fixture();
  f.issueSession();
  f.cookies.setAll(
    [{ name: "auth", value: "refreshed-session", options: {} }],
    {},
  );
  f.publish();
  assert.deepEqual(f.sent, [
    "pkce:",
    "auth:refreshed-session",
    "Cache-Control:private, no-store",
  ]);
});

test("real SSR client stages an OTP exchange and only verified success can publish session cookies", async () => {
  const { createServerClient } = await import("@supabase/ssr");
  for (const accepted of [true, false]) {
    const deferred = createDeferredAuthCookies([]);
    const network: string[] = [];
    const sent: string[] = [];
    const cache: Record<string, string> = {};
    const client = createServerClient(
      "https://fixture.supabase.co",
      "fixture-anon-key",
      {
        cookies: { getAll: deferred.getAll, setAll: deferred.setAll },
        global: {
          fetch: async (input) => {
            const url = new URL(
              typeof input === "string" || input instanceof URL
                ? input
                : input.url,
            );
            network.push(url.pathname);
            if (url.pathname === "/auth/v1/verify")
              return Response.json(session);
            if (url.pathname === "/auth/v1/user") return Response.json(user);
            if (url.pathname === "/auth/v1/logout")
              return new Response(null, { status: 204 });
            throw Error("Unexpected synthetic network request");
          },
        },
      },
    );
    let persisted = false;
    const result = await completeSignInCallback(otpCallback, {
      exchangeCode: (code) => client.auth.exchangeCodeForSession(code),
      verifyOtp: (token_hash, type) =>
        client.auth.verifyOtp({ token_hash, type }),
      verifyUser: () => client.auth.getUser(),
      persist: async () => {
        if (!accepted) throw Error("Fixture denied persistence");
        persisted = true;
      },
      clearSession: async () =>
        (await client.auth.signOut({ scope: "local" })).error,
    });
    assert.equal(sent.length, 0);
    assert.equal(result.status, accepted ? "saved" : "failed");
    assert.equal(persisted, accepted);
    assert.deepEqual(
      network,
      accepted
        ? ["/auth/v1/verify", "/auth/v1/user"]
        : ["/auth/v1/verify", "/auth/v1/user", "/auth/v1/logout"],
    );
    if (result.status === "saved") {
      deferred.publish(
        ({ name }) => sent.push(name),
        (name, value) => {
          cache[name] = value;
        },
      );
      assert.ok(sent.some((name) => name.startsWith("sb-fixture-auth-token")));
      assert.match(cache["Cache-Control"] ?? "", /no-store/);
    } else {
      assert.equal(sent.length, 0);
    }
  }
});
