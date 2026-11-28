import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  isRazorpayCheckoutUrl,
  verifyRazorpayWebhookSignature,
} from "./razorpay-signature";

const webhookSecret = "synthetic-webhook-secret";
const rawBody = JSON.stringify({
  event: "subscription.charged",
  payload: { subscription: { entity: { id: "sub_synthetic" } } },
});

function signatureFor(body: string, secret = webhookSecret): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

test("accepts a valid HMAC-SHA256 signature for the exact raw body", () => {
  const signature = signatureFor(rawBody);

  assert.equal(
    verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret),
    true,
  );
});

test("accepts the same signature when the exact body is supplied as bytes", () => {
  const signature = signatureFor(rawBody);

  assert.equal(
    verifyRazorpayWebhookSignature(
      Buffer.from(rawBody, "utf8"),
      signature,
      webhookSecret,
    ),
    true,
  );
});

test("rejects a changed body or incorrect webhook secret", () => {
  const signature = signatureFor(rawBody);

  assert.equal(
    verifyRazorpayWebhookSignature(
      `${rawBody} `,
      signature,
      webhookSecret,
    ),
    false,
  );
  assert.equal(
    verifyRazorpayWebhookSignature(
      rawBody,
      signature,
      "different-synthetic-secret",
    ),
    false,
  );
});

test("rejects missing, malformed, and non-hex webhook signatures", () => {
  for (const signature of [
    "",
    "not-a-signature",
    "a".repeat(63),
    "g".repeat(64),
  ]) {
    assert.equal(
      verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret),
      false,
      `Expected malformed signature to be rejected: ${signature}`,
    );
  }
});

test("accepts only HTTPS checkout links on the exact Razorpay short-link host", () => {
  assert.equal(isRazorpayCheckoutUrl("https://rzp.io/i/synthetic"), true);
  assert.equal(isRazorpayCheckoutUrl("http://rzp.io/i/synthetic"), false);
  assert.equal(
    isRazorpayCheckoutUrl("https://rzp.io.attacker.example/i/synthetic"),
    false,
  );
  assert.equal(
    isRazorpayCheckoutUrl("https://attacker.example/rzp.io/i/synthetic"),
    false,
  );
  assert.equal(isRazorpayCheckoutUrl("javascript:alert(1)"), false);
});
