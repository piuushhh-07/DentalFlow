import assert from "node:assert/strict";
import test from "node:test";

import {
  deliverSalesEnquiry,
  salesEnquiryConfig,
  salesEnquirySchema,
} from "./sales-enquiry";

const env = {
  DENTALFLOW_SALES_ENQUIRIES_ENABLED: "true",
  NEXT_PUBLIC_SITE_URL: "https://example.com",
  SALES_REDIS_REST_URL: "https://example.upstash.io",
  SALES_REDIS_REST_TOKEN: "synthetic-token",
  SALES_RATE_LIMIT_SECRET: "x".repeat(32),
  SALES_RESEND_API_KEY: "re_synthetic",
  SALES_EMAIL_FROM: "sales@example.com",
  SALES_EMAIL_TO: "inbox@example.com",
};
const enquiry = salesEnquirySchema.parse({
  name: "Example owner",
  clinic: "Example clinic",
  email: "OWNER@example.com",
  purpose: "demo",
  consent: true,
  website: "",
});

test("enquiries fail closed unless every server setting is present", () => {
  assert.equal(salesEnquiryConfig({}), null);
  assert.ok(salesEnquiryConfig(env));
  assert.equal(
    salesEnquiryConfig({ ...env, SALES_REDIS_REST_TOKEN: "" }),
    null,
  );
  assert.equal(
    salesEnquiryConfig({ ...env, SALES_REDIS_REST_URL: "https://evil.test" }),
    null,
  );
});

test("enquiries require consent and reject spam fields or unexpected data", () => {
  assert.equal(enquiry.email, "owner@example.com");
  assert.equal(
    salesEnquirySchema.safeParse({ ...enquiry, consent: false }).success,
    false,
  );
  assert.equal(
    salesEnquirySchema.safeParse({ ...enquiry, website: "spam" }).success,
    false,
  );
  assert.equal(
    salesEnquirySchema.safeParse({ ...enquiry, patient: "unexpected" }).success,
    false,
  );
});

test("shared quota denial prevents all email delivery", async () => {
  const config = salesEnquiryConfig(env);
  assert.ok(config);
  let calls = 0;
  const result = await deliverSalesEnquiry(config, enquiry, async () => {
    calls++;
    return Response.json({ result: 0 });
  });
  assert.equal(result, "limited");
  assert.equal(calls, 1);
});

test("provider failures fail closed and accepted email uses fixed recipient", async () => {
  const config = salesEnquiryConfig(env);
  assert.ok(config);
  assert.equal(
    await deliverSalesEnquiry(config, enquiry, async () => {
      throw new Error("Unavailable");
    }),
    "unavailable",
  );
  let calls = 0;
  const result = await deliverSalesEnquiry(config, enquiry, async (_, init) => {
    calls++;
    if (calls === 1) {
      assert.doesNotMatch(String(init?.body), /owner@example.com/);
      return Response.json({ result: 1 });
    }
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(body.to, ["inbox@example.com"]);
    assert.match(body.text, /owner@example.com/);
    return Response.json({ id: "10000000-0000-4000-8000-000000000001" });
  });
  assert.equal(result, "accepted");
  assert.equal(calls, 2);
});
