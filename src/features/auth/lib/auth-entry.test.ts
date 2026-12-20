import assert from "node:assert/strict";
import test from "node:test";

import type { User } from "@supabase/supabase-js";

import { shouldRedirectVerifiedAccountEntry } from "./auth-entry";

const confirmedUser: User = {
  id: "10000000-0000-4000-8000-000000000001",
  app_metadata: {},
  user_metadata: {},
  aud: "authenticated",
  created_at: "2026-01-01T00:00:00Z",
  email: "fixture@example.test",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  is_anonymous: false,
};

test("only a freshly verified confirmed account leaves the auth entry page", async () => {
  assert.equal(
    await shouldRedirectVerifiedAccountEntry(async () => ({
      data: { user: confirmedUser },
      error: null,
    })),
    true,
  );

  for (const user of [
    null,
    { ...confirmedUser, is_anonymous: true },
    { ...confirmedUser, email_confirmed_at: undefined },
    { ...confirmedUser, email_confirmed_at: "invalid" },
    { ...confirmedUser, email_confirmed_at: "2999-01-01T00:00:00Z" },
  ]) {
    assert.equal(
      await shouldRedirectVerifiedAccountEntry(async () => ({
        data: { user },
        error: null,
      })),
      false,
    );
  }
});

test("provider verification failures leave entry available for recovery or sign-in", async () => {
  const error = new Error("private provider detail");
  assert.equal(
    await shouldRedirectVerifiedAccountEntry(async () => ({
      data: { user: confirmedUser },
      error,
    })),
    false,
  );
  assert.equal(
    await shouldRedirectVerifiedAccountEntry(async () => {
      throw error;
    }),
    false,
  );
});
