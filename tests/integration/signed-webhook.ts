import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import type { TestContext } from "node:test";
import { POST } from "@/app/api/webhooks/razorpay/route";
import { prisma } from "@/lib/db/prisma";

// Call the same handler as the deployed receiver in-process. No provider
// account, HTTP client or configured signing key participates in this test.
export function signedWebhookFixture(context: TestContext) {
  assert.equal(
    process.env.DENTALFLOW_INTEGRATION_RUNNER,
    "verified-disposable-supabase-target",
  );
  const original = process.env.RAZORPAY_WEBHOOK_SECRET;
  const key = randomBytes(32).toString("hex");
  context.after(() => {
    if (original === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = original;
  });
  process.env.RAZORPAY_WEBHOOK_SECRET = key;

  function post(id: string, body: string, tamper = false) {
    // Both bodies parse to identical JSON. Only the exact bytes are signed.
    const signed = body + "\n";
    return POST(
      new Request("https://example.invalid/api/webhooks/razorpay", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-razorpay-event-id": id,
          "x-razorpay-signature": createHmac("sha256", key)
            .update(signed)
            .digest("hex"),
        },
        body: tamper ? signed + " " : signed,
      }),
    );
  }

  return {
    async rejectTampered(id: string, body: string) {
      const response = await post(id, body, true);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        error: "Invalid webhook signature.",
      });
      assert.equal(
        await prisma.billingWebhookEvent.count({
          where: { providerEventId: id },
        }),
        0,
      );
    },
    async deliver(
      id: string,
      body: string,
      expected: "processed" | "duplicate" = "processed",
    ) {
      const response = await post(id, body);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        received: true,
        result: expected,
      });
      assert.deepEqual(
        await prisma.billingWebhookEvent.findUniqueOrThrow({
          where: { providerEventId: id },
          select: { status: true, attemptCount: true },
        }),
        { status: "PROCESSED", attemptCount: 1 },
      );
    },
    async rejectConflict(id: string, body: string) {
      const response = await post(id, body);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        error: "Invalid webhook event.",
      });
    },
    async expectProcessingFailure(id: string, body: string) {
      const response = await post(id, body);
      assert.equal(response.status, 500);
      assert.deepEqual(await response.json(), {
        error: "Webhook event processing failed.",
      });
      assert.deepEqual(
        await prisma.billingWebhookEvent.findUniqueOrThrow({
          where: { providerEventId: id },
          select: { status: true, processedAt: true, attemptCount: true },
        }),
        { status: "FAILED", processedAt: null, attemptCount: 1 },
      );
    },
  };
}
