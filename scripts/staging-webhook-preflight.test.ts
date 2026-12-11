import assert from "node:assert/strict";
import test from "node:test";

import { verifyStagingWebhookReceiver } from "./staging-webhook-preflight";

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
