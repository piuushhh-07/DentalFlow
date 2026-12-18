import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import test from "node:test";

import { POST } from "../staging-webhook/app/api/webhooks/razorpay/route";
import { verifyStagingWebhookReceiver } from "./staging-webhook-preflight";
import { checkStagingSigningSecret } from "./staging-webhook-signature-check";
import { verifyProcessedAuthorization } from "./staging-signed-delivery-evidence";
import {
  authorizationRetryFingerprint,
  verifyAuthorizationRetryBaseline,
} from "./staging-authorization-retry";

test("preflight sends only an unsigned request to the dedicated receiver", async () => {
  const request: typeof fetch = async (url, options) => {
    assert.equal(
      url,
      "https://dentalflow-staging-webhook.vercel.app/api/webhooks/razorpay",
    );
    assert.equal(options?.method, "POST");
    assert.equal(options?.body, "{}");
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal);
    assert.deepEqual(options?.headers, {
      "content-type": "application/json",
    });
    return Response.json(
      { error: "Invalid webhook signature." },
      { status: 400 },
    );
  };
  await verifyStagingWebhookReceiver(request);
});

test("staging rejection labels preserve responses and omit all request data", async (t) => {
  const original = process.env;
  const key = randomBytes(32).toString("hex");
  t.after(() => {
    process.env = original;
  });
  process.env = {
    ...original,
    DATABASE_URL:
      "postgresql://fixture.zlloccntplmjtmqpntiy@invalid-region.pooler.supabase.com:6543/postgres",
    RAZORPAY_KEY_ID: "rzp_test_fixture",
    RAZORPAY_WEBHOOK_SECRET: key,
  };
  const logs: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => logs.push(args));
  const send = (
    body: string | Uint8Array<ArrayBuffer>,
    headers: Record<string, string>,
  ) =>
    POST(
      new Request("https://example.invalid/api/webhooks/razorpay", {
        method: "POST",
        body,
        headers,
      }),
    );
  const payload = '{"private":"fixture"}';
  const event = { "x-razorpay-event-id": "private-event" };
  const sign = (body: string | Uint8Array) => ({
    "x-razorpay-signature": createHmac("sha256", key)
      .update(body)
      .digest("hex"),
  });
  const invalidUtf8 = new Uint8Array([0xff]);
  const invalid = async (response: Response, error: string) => {
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error });
  };
  const badSignature = "Invalid webhook signature.";
  await invalid(await send("{}", {}), badSignature);
  assert.deepEqual(logs, []);
  await invalid(await send(payload, event), badSignature);
  await invalid(
    await send(payload + " ", { ...event, ...sign(payload) }),
    badSignature,
  );
  await invalid(
    await send(payload, sign(payload)),
    "Invalid webhook event ID.",
  );
  await invalid(
    await send(invalidUtf8, { ...event, ...sign(invalidUtf8) }),
    "Invalid webhook encoding.",
  );

  process.env.RAZORPAY_KEY_ID = "rzp_live_fixture";
  assert.equal((await send(payload, event)).status, 503);
  assert.deepEqual(logs, [
    ["[staging-webhook]", "signature_missing"],
    ["[staging-webhook]", "signature_rejected"],
    ["[staging-webhook]", "event_id_rejected"],
    ["[staging-webhook]", "encoding_rejected"],
  ]);
});

test("preflight rejects missing configuration, unexpected acceptance and wrong responses", async () => {
  for (const status of [200, 401, 404, 500, 503]) {
    await assert.rejects(
      verifyStagingWebhookReceiver(async () =>
        Response.json({ error: "Unavailable" }, { status }),
      ),
      /not ready/,
    );
  }
  await assert.rejects(
    verifyStagingWebhookReceiver(async () =>
      Response.json({ error: "Different error" }, { status: 400 }),
    ),
    /unexpected response/,
  );
  await assert.rejects(
    verifyStagingWebhookReceiver(async () => {
      throw new Error("private network details");
    }),
    (error: Error) =>
      /preflight deadline/.test(error.message) &&
      !error.message.includes("private network details"),
  );
  await assert.rejects(
    verifyStagingWebhookReceiver(
      async () => new Response("invalid JSON", { status: 400 }),
    ),
    /unexpected response/,
  );
});

test("signed preflight checks the deployed secret without supplying an event ID", async () => {
  const key = "synthetic-signing-key";
  const expected = createHmac("sha256", key).update("{}").digest("hex");
  const signatures: string[] = [];
  const request: typeof fetch = async (url, options) => {
    assert.equal(
      url,
      "https://dentalflow-staging-webhook.vercel.app/api/webhooks/razorpay",
    );
    assert.equal(options?.method, "POST");
    assert.equal(options?.body, "{}");
    assert.equal(options?.redirect, "error");
    assert.ok(options?.signal);
    const headers = new Headers(options?.headers);
    assert.equal(headers.has("x-razorpay-event-id"), false);
    const signature = headers.get("x-razorpay-signature") ?? "";
    signatures.push(signature);
    return Response.json(
      {
        error:
          signature === expected
            ? "Invalid webhook event ID."
            : "Invalid webhook signature.",
      },
      { status: 400 },
    );
  };

  assert.equal(await checkStagingSigningSecret(key, request), "matched");
  assert.equal(signatures.length, 2);
  assert.notEqual(signatures[0], expected);
  assert.equal(signatures[1], expected);
  await assert.rejects(
    checkStagingSigningSecret("different-secret", request),
    /signing secret does not match/,
  );
});

test("signature preflight rejects an unverified negative control", async () => {
  for (const status of [200, 503, 400]) {
    await assert.rejects(
      checkStagingSigningSecret("fixture", async () =>
        Response.json({ error: "Unexpected response" }, { status }),
      ),
      /negative signature control failed/,
    );
  }
});

test("signed-delivery evidence correlates the exact processed event to the authorized trial", () => {
  const authorizedAt = new Date("2026-12-17T10:00:00Z");
  const expected = {
    eventId: "evt_fixture",
    providerId: "sub_fixture",
    planId: "plan_fixture",
    authorizedAt,
    checkoutExpiresAt: +authorizedAt + 60_000,
  };
  const event = {
    providerEventId: expected.eventId,
    eventType: "subscription.authenticated",
    status: "PROCESSED",
    attemptCount: 1,
    eventCreatedAt: authorizedAt,
    processedAt: new Date(+authorizedAt + 2_000),
    receivedAt: new Date(+authorizedAt + 1_000),
    processingStartedAt: null,
    payload: {
      eventType: "subscription.authenticated",
      subscription: {
        id: expected.providerId,
        planId: expected.planId,
        status: "authenticated",
      },
    },
  };
  verifyProcessedAuthorization(event, expected);
  for (const change of [
    { providerEventId: "evt_other" },
    { eventType: "subscription.charged" },
    { status: "FAILED" },
    { attemptCount: 0 },
    { attemptCount: 1.5 },
    { processedAt: null },
    { processedAt: new Date(+authorizedAt - 1) },
    { processingStartedAt: authorizedAt },
    { eventCreatedAt: new Date(+authorizedAt + 1) },
    { payload: { ...event.payload, subscription: { id: "sub_other" } } },
  ]) {
    assert.throws(() =>
      verifyProcessedAuthorization({ ...event, ...change }, expected),
    );
  }
});

test("authorization retry fingerprint detects any persisted evidence change", () => {
  const start = new Date("2026-12-18T10:00:00Z");
  const end = new Date(+start + 7 * 86_400_000);
  const evidence = {
    eventId: "evt_fixture",
    providerId: "sub_fixture",
    subscriptionId: "local_fixture",
    planId: "plan_fixture",
    receivedAt: new Date(+start + 1_000),
    processedAt: new Date(+start + 2_000),
    eventCreatedAt: start,
    attemptCount: 1,
    trialStartedAt: start,
    trialEndsAt: end,
  };
  const baseline = authorizationRetryFingerprint(evidence);
  assert.match(baseline, /^[0-9a-f]{64}$/);
  assert.equal(verifyAuthorizationRetryBaseline(baseline, ""), "baseline");
  assert.equal(
    verifyAuthorizationRetryBaseline(
      authorizationRetryFingerprint({ ...evidence }),
      baseline,
    ),
    "matched",
  );
  for (const change of [
    { eventId: "evt_other" },
    { providerId: "sub_other" },
    { subscriptionId: "local_other" },
    { planId: "plan_other" },
    { receivedAt: new Date(+start + 1_001) },
    { processedAt: new Date(+start + 2_001) },
    { eventCreatedAt: new Date(+start + 1) },
    { attemptCount: 2 },
    { trialStartedAt: new Date(+start + 1) },
    { trialEndsAt: new Date(+end + 1) },
  ]) {
    assert.throws(() =>
      verifyAuthorizationRetryBaseline(
        authorizationRetryFingerprint({ ...evidence, ...change }),
        baseline,
      ),
    );
  }
  assert.throws(() => verifyAuthorizationRetryBaseline(baseline, "invalid"));
});
