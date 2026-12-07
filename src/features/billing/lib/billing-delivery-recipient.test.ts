import assert from "node:assert/strict";
import test from "node:test";
import { confirmedBillingEmail } from "./billing-delivery-recipient";

const now = new Date("2026-12-07T12:00:00Z");
const account = {
  id: "owner",
  email: "owner@example.test",
  email_confirmed_at: "2026-12-06T12:00:00Z",
};

test("billing email requires current verified account and matching identity", () => {
  assert.equal(
    confirmedBillingEmail("owner", account, now),
    "owner@example.test",
  );
  assert.equal(confirmedBillingEmail("other", account, now), null);
  assert.equal(confirmedBillingEmail("owner", null, now), null);
  for (const change of [
    { email_confirmed_at: undefined },
    { email_confirmed_at: "invalid" },
    { email_confirmed_at: "2026-12-08T12:00:00Z" },
    { email: "invalid" },
    { is_anonymous: true },
    { banned_until: "2026-12-08T12:00:00Z" },
    { banned_until: "invalid" },
  ]) {
    assert.equal(
      confirmedBillingEmail("owner", { ...account, ...change }, now),
      null,
    );
  }
});
