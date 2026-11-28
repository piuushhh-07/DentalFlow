import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import { verifyRazorpayWebhookSignature } from "./razorpay-signature";

const webhookSecret = "synthetic-webhook-secret";
const rawBody = '{"event":"subscription.charged","created_at":1}';
const signature = createHmac("sha256", webhookSecret)
  .update(rawBody, "utf8")
  .digest("hex");

test("verifies the exact webhook payload when provided as bytes", () => {
  assert.equal(
    verifyRazorpayWebhookSignature(
      Buffer.from(rawBody, "utf8"),
      signature,
      webhookSecret,
    ),
    true,
  );
});

test("rejects a mismatched secret and malformed signature encodings", () => {
  assert.equal(
    verifyRazorpayWebhookSignature(
      rawBody,
      signature,
      "different-synthetic-secret",
    ),
    false,
  );

  for (const malformedSignature of [
    "",
    "not-a-signature",
    "a".repeat(63),
    "g".repeat(64),
  ]) {
    assert.equal(
      verifyRazorpayWebhookSignature(
        rawBody,
        malformedSignature,
        webhookSecret,
      ),
      false,
    );
  }
});
