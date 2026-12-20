import assert from "node:assert/strict";
import test from "node:test";

import {
  isRecoveryCallbackExchange,
  parseSignInCallback,
} from "./auth-callback-query";

test("accepts unambiguous sign-in callbacks, preserving supported OTP types", () => {
  assert.deepEqual(parseSignInCallback(new URLSearchParams("code=fixture")), {
    kind: "code",
    code: "fixture",
  });
  for (const type of [
    "signup",
    "invite",
    "magiclink",
    "email_change",
    "email",
  ]) {
    assert.deepEqual(
      parseSignInCallback(new URLSearchParams({ token_hash: "fixture", type })),
      {
        kind: "otp",
        tokenHash: "fixture",
        type,
      },
    );
  }
});

test("excludes recovery and ambiguous callback credentials before any auth call", () => {
  for (const query of [
    "token_hash=fixture&type=recovery",
    "code=fixture&type=recovery",
    "code=fixture&token_hash=fixture2",
    "code=fixture&code=fixture2",
    "token_hash=fixture&token_hash=fixture2&type=signup",
    "token_hash=fixture&type=signup&type=recovery",
    "token_hash=fixture",
    "token_hash=fixture&type=unknown",
  ]) {
    assert.equal(parseSignInCallback(new URLSearchParams(query)), null, query);
  }
});

test("detects provider-marked recovery PKCE exchange data", () => {
  assert.equal(isRecoveryCallbackExchange({ redirectType: "recovery" }), true);
  assert.equal(isRecoveryCallbackExchange({ redirectType: null }), false);
  assert.equal(isRecoveryCallbackExchange({}), false);
});
