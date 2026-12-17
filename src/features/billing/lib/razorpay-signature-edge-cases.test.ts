import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  isRazorpayCheckoutUrl,
  verifyRazorpayWebhookSignature,
} from "./razorpay-signature";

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

test("empty or whitespace-only webhook secrets cannot authenticate events", () => {
  for (const secret of ["", " "]) {
    const signed = createHmac("sha256", secret).update(rawBody).digest("hex");
    assert.equal(
      verifyRazorpayWebhookSignature(rawBody, signed, secret),
      false,
    );
  }
});

test("checkout links reject credentials, unexpected ports and lookalike origins", () => {
  assert.equal(isRazorpayCheckoutUrl("https://rzp.io/i/checkout"), true);
  for (const url of [
    "https://user:password@rzp.io/i/checkout",
    "https://rzp.io:8443/i/checkout",
    "https://rzp.io/",
    "https://rzp.io.example.com/i/checkout",
    "http://rzp.io/i/checkout",
  ]) {
    assert.equal(isRazorpayCheckoutUrl(url), false);
  }
});
