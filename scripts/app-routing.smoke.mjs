// Run against the production build started on loopback by CI.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

const origin = "http://127.0.0.1:3178";

test("the installed app starts at sign-in and routes protected requests through the session proxy", async () => {
  for (const path of ["/", "/clinics", "/api/webhooks/razorpay/other"]) {
    const response = await fetch(origin + path + "?q=private", {
      redirect: "manual",
    });
    assert.equal(response.status, 307);
    assert.equal(
      new URL(response.headers.get("location"), origin).pathname,
      "/login",
    );
    assert.equal(new URL(response.headers.get("location"), origin).search, "");
    assert.match(response.headers.get("cache-control"), /no-store/);
  }
  const manifest = await (await fetch(origin + "/manifest.webmanifest")).json();
  assert.equal(manifest.start_url, "/");
  for (const icon of manifest.icons) {
    assert.equal(
      (await fetch(origin + icon.src)).headers.get("content-type"),
      "image/png",
    );
  }
});

test("Razorpay callbacks reach signature checks without a browser login", async () => {
  const body = "{}";
  const signature = createHmac("sha256", "synthetic-routing-test")
    .update(body)
    .digest("hex");
  for (const [value, message] of [
    ["invalid", "Invalid webhook signature."],
    [signature, "Invalid webhook event ID."],
  ]) {
    const response = await fetch(origin + "/api/webhooks/razorpay", {
      method: "POST",
      redirect: "manual",
      headers: { "x-razorpay-signature": value },
      body,
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: message });
  }
});
