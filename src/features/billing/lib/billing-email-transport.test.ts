import assert from "node:assert/strict";
import test from "node:test";

import { createBillingEmailTransport } from "./billing-email-transport";

const env = {
  BILLING_RESEND_API_KEY: "re_synthetic",
  BILLING_EMAIL_FROM: "billing@example.test",
  BILLING_EMAIL_STAGING_RECIPIENT: "owner@example.test",
};
const message = {
  email: "owner@example.test",
  subject: "Synthetic billing message",
  text: "Synthetic body",
};
const id = "10000000-0000-4000-8000-000000000001";
const key = "dentalflow-billing-" + id;
const signal = new AbortController().signal;

test("billing transport uses fixed provider, recipient and stable key", async () => {
  const send = createBillingEmailTransport(env, async (url, init) => {
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal(init?.redirect, "error");
    assert.equal(init?.signal, signal);
    assert.equal(new Headers(init?.headers).get("Idempotency-Key"), key);
    assert.deepEqual(JSON.parse(String(init?.body)), {
      from: "DentalFlow <billing@example.test>",
      to: [message.email],
      subject: message.subject,
      text: message.text,
    });
    return Response.json({ id });
  });
  assert.deepEqual(await send(message, key, signal), {
    kind: "accepted",
    providerMessageId: id,
  });
});

test("billing transport blocks non-allowlisted recipients before network", async () => {
  let calls = 0;
  const send = createBillingEmailTransport(env, async () => {
    calls++;
    return Response.json({ id });
  });
  assert.deepEqual(
    await send({ ...message, email: "other@example.test" }, key, signal),
    { kind: "skip" },
  );
  assert.equal(calls, 0);
  assert.throws(() => createBillingEmailTransport({}));
});

test("billing transport quarantines ambiguous provider responses", async () => {
  for (const [status, kind] of [
    [429, "retryable-rejection"],
    [401, "permanent-rejection"],
    [422, "permanent-rejection"],
    [409, "uncertain"],
    [500, "uncertain"],
    [200, "uncertain"],
  ] as const) {
    const send = createBillingEmailTransport(env, async () =>
      Response.json({}, { status }),
    );
    assert.deepEqual(await send(message, key, signal), { kind });
  }
  const send = createBillingEmailTransport(env, async () => {
    throw new Error("Synthetic network failure");
  });
  assert.deepEqual(await send(message, key, signal), { kind: "uncertain" });
});
