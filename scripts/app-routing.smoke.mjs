// Run against the production build started on loopback by CI.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

const origin = "http://127.0.0.1:3178";

test("the installed app starts at sign-in and routes protected requests through the session proxy", async () => {
  const clinic = "/clinic/10000000-0000-4000-8000-000000000001";
  for (const path of [
    "/",
    "/clinics",
    "/onboarding",
    "/platform-admin",
    "/platform-admin/sign-in",
    "/platform-admin/clinics",
    "/platform-admin/receipts",
    "/platform-admin/audit",
    "/platform-admin/private",
    clinic,
    clinic + "/patients",
    clinic + "/patients/20000000-0000-4000-8000-000000000002/export",
    clinic + "/appointments/export",
    clinic + "/reports/export",
    clinic + "/branches/reports/export",
    clinic + "/branches/trends/export",
    clinic + "/hr/attendance/reports/export",
    clinic + "/billing/history/30000000-0000-4000-8000-000000000003/record",
    clinic + "/appointments",
    clinic + "/billing",
    clinic + "/insurance/claims",
    clinic + "/settings/team",
    clinic + "/finance/cashbook",
    "/api/webhooks/razorpay/other",
  ]) {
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

test("development demo routes are unavailable in the production build", async () => {
  for (const path of ["/demo", "/demo/patients", "/demo/appointments"]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 404);
  }
});

test("public liveness is available without authentication", async () => {
  const response = await fetch(origin + "/api/health/live", {
    redirect: "manual",
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ok");
});

test("both reminder cron methods reject anonymous and invalid tokens", async () => {
  for (const method of ["GET", "POST"]) {
    for (const token of [null, "Bearer invalid"]) {
      const response = await fetch(origin + "/api/cron/whatsapp-reminders", {
        method,
        redirect: "manual",
        headers: token ? { authorization: token } : {},
      });
      assert.equal(response.status, 401);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.deepEqual(await response.json(), { error: "Unauthorized." });
    }
  }
});

test("billing scan rejects unauthenticated callers without session redirects", async () => {
  const response = await fetch(origin + "/api/cron/billing-notification-scan", {
    method: "POST",
    redirect: "manual",
  });
  assert.equal(response.status, 401);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await response.json(), { error: "Unauthorized." });
});

test("billing delivery rejects unauthorized callers", async () => {
  const response = await fetch(
    origin + "/api/cron/billing-notification-delivery",
    { method: "POST", redirect: "manual" },
  );
  assert.equal(response.status, 401);
  assert.match(response.headers.get("cache-control"), /no-store/);
});

test("registration page is reachable and disabled by default", async () => {
  const response = await fetch(origin + "/register", { redirect: "manual" });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /New clinic registration is not open yet/);
});

test("password recovery is reachable and disabled by default", async () => {
  for (const path of ["/forgot-password", "/reset-password"]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /not available yet|recovery link is unavailable/);
  }
});

test("authentication pages share branding and accessible headings", async () => {
  for (const [path, heading] of [
    ["/login", "Welcome back"],
    ["/register", "Create your account"],
    ["/forgot-password", "Reset your password"],
    ["/reset-password", "Choose a new password"],
  ]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /DentalFlow/);
    assert.match(html, new RegExp(heading));
    if (path === "/login") {
      assert.match(html, /aria-label="Show password"/);
      assert.match(html, /autocomplete="current-password"/i);
    }
  }
});

test("public marketing is reachable while the clinic workspace stays private", async () => {
  const response = await fetch(origin + "/product", { redirect: "manual" });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /A better flow for every clinic/);
  assert.match(html, /New clinic registration is not open yet/);
  assert.match(html, /Starter/);
  assert.match(html, /Professional/);
  assert.match(html, /Clinic Plus/);
  const protectedResponse = await fetch(origin + "/product/private", {
    redirect: "manual",
  });
  assert.equal(protectedResponse.status, 307);
  assert.equal(
    new URL(protectedResponse.headers.get("location"), origin).pathname,
    "/login",
  );
});

test("marketing features are public without opening other routes", async () => {
  const response = await fetch(origin + "/product/features", {
    redirect: "manual",
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Connected clinic workflows/);
  assert.match(html, /Plan-specific features/);
  assert.match(html, /Insurance management/);
  assert.match(html, /Professional/);
  const protectedResponse = await fetch(origin + "/product/features/private", {
    redirect: "manual",
  });
  assert.equal(protectedResponse.status, 307);
  assert.equal(
    new URL(protectedResponse.headers.get("location"), origin).pathname,
    "/login",
  );
});

test("public pricing shows planned prices and trial terms without opening private routes", async () => {
  const response = await fetch(origin + "/product/pricing", {
    redirect: "manual",
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Choose the right plan for your clinic/);
  assert.match(html, /Compare plan capabilities/);
  assert.match(html, /Seven-day trial and billing/);
  assert.match(html, /verified recurring payment authorization/);
  assert.match(html, /New clinic registration is not open yet/);
  const protectedResponse = await fetch(origin + "/product/pricing/private", {
    redirect: "manual",
  });
  assert.equal(protectedResponse.status, 307);
  assert.equal(
    new URL(protectedResponse.headers.get("location"), origin).pathname,
    "/login",
  );
});

test("public product tour is fictional and does not expose development demo routes", async () => {
  const response = await fetch(origin + "/product/demo", {
    redirect: "manual",
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Explore a day at an example clinic/);
  assert.match(html, /Fictional data only/);
  assert.match(html, /Next workflow/);
  const protectedResponse = await fetch(origin + "/product/demo/private", {
    redirect: "manual",
  });
  assert.equal(protectedResponse.status, 307);
  assert.equal(
    new URL(protectedResponse.headers.get("location"), origin).pathname,
    "/login",
  );
});

test("public FAQ explains trial terms and preserves private route protection", async () => {
  const response = await fetch(origin + "/product/faq", {
    redirect: "manual",
  });
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Frequently asked questions/);
  assert.match(html, /How does the seven-day trial work/);
  assert.match(html, /verified recurring payment authorization/);
  assert.match(html, /New clinic registration is not open yet/);
  assert.match(html, /<details/);
  const protectedResponse = await fetch(origin + "/product/faq/private", {
    redirect: "manual",
  });
  assert.equal(protectedResponse.status, 307);
  assert.equal(
    new URL(protectedResponse.headers.get("location"), origin).pathname,
    "/login",
  );
});

test("public sales enquiries remain disabled without approved configuration", async () => {
  const response = await fetch(origin + "/product/contact", {
    redirect: "manual",
  });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Online enquiries are not available yet/);
  const submit = await fetch(origin + "/api/public/sales-enquiry", {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  assert.equal(submit.status, 503);
  assert.match(submit.headers.get("cache-control"), /no-store/);
  const privateRoute = await fetch(
    origin + "/api/public/sales-enquiry/private",
    { redirect: "manual" },
  );
  assert.equal(privateRoute.status, 307);
});

test("legal pages expose publication status but not unapproved terms", async () => {
  for (const slug of [
    "privacy",
    "terms",
    "subscription",
    "refunds",
    "data-retention",
  ]) {
    const response = await fetch(origin + "/product/legal/" + slug, {
      redirect: "manual",
    });
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /Publication pending/);
    assert.match(html, /noindex/);
    assert.doesNotMatch(html, /The proposed notice covers/);
  }
  const privateRoute = await fetch(origin + "/product/legal/privacy/private", {
    redirect: "manual",
  });
  assert.equal(privateRoute.status, 307);
});

test("marketing SEO is closed by default without exposing protected routes", async () => {
  const robots = await fetch(origin + "/robots.txt", { redirect: "manual" });
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Disallow: \//);
  const sitemap = await fetch(origin + "/sitemap.xml", { redirect: "manual" });
  assert.equal(sitemap.status, 200);
  assert.doesNotMatch(await sitemap.text(), /<loc>/);
  for (const path of ["/product", "/product/pricing", "/login", "/register"]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /noindex/);
  }
});

test("generic sign-in callbacks refuse recovery and ambiguous credentials without setting session cookies", async () => {
  for (const [callback, destination] of [
    ["/auth/callback", "/login"],
    ["/portal/auth/callback", "/portal"],
  ]) {
    for (const query of [
      "token_hash=fixture&type=recovery",
      "code=fixture&type=recovery",
      "code=first&code=second",
    ]) {
      const response = await fetch(origin + callback + "?" + query, {
        redirect: "manual",
      });
      assert.equal(response.status, 307);
      const target = new URL(response.headers.get("location"), origin);
      assert.equal(target.pathname, destination);
      assert.equal(target.search, "?error=verification");
      assert.equal(response.headers.get("set-cookie"), null);
      assert.match(response.headers.get("cache-control"), /no-store/);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    }
  }
});
