import assert from "node:assert/strict";
import { test } from "node:test";

import type { BrowserContext, Page } from "@playwright/test";

import { openProtectedStagingPreview } from "./staging-billing-preview";
import { STAGING_BILLING_VERIFIED_MARKER } from "../src/features/billing/lib/staging-webhook-target";

import {
  isStagingStaffLanding,
  openReviewedStagingLogin,
  reviewedStagingOrigin,
  reviewedStagingClinicUrl,
} from "../tests/e2e/reviewed-staging-login";

const host = "reviewed-preview.example.com";
const origin = `https://${host}`;

test("staged browser target is an exact dedicated HTTPS origin", () => {
  assert.equal(
    reviewedStagingOrigin({
      PLAYWRIGHT_BASE_URL: origin,
      E2E_ALLOWED_HOST: host,
    }).origin,
    origin,
  );
  for (const url of [
    undefined,
    "not a URL",
    `http://${host}`,
    `https://user:pass@${host}`,
    `${origin}:8443`,
    `${origin}/login`,
    `${origin}?next=other`,
    `${origin}#fragment`,
    "https://other.example.com",
  ]) {
    assert.throws(() =>
      reviewedStagingOrigin({
        PLAYWRIGHT_BASE_URL: url,
        E2E_ALLOWED_HOST: host,
      }),
    );
  }
  assert.throws(() => reviewedStagingOrigin({ PLAYWRIGHT_BASE_URL: origin }));
  assert.throws(() =>
    reviewedStagingOrigin({
      PLAYWRIGHT_BASE_URL: "https://dental-flow-brown.vercel.app",
      E2E_ALLOWED_HOST: "dental-flow-brown.vercel.app",
    }),
  );
});

test("login guard rejects redirects and unexpected navigation", async () => {
  const env = {
    PLAYWRIGHT_BASE_URL: origin,
    E2E_ALLOWED_HOST: host,
  };
  const guardUrl = `${origin}/staging/billing-walkthrough`;
  const loginUrl = `${origin}/login`;

  function mockPage(
    status: number,
    redirected: boolean,
    url: string,
    isolation = true,
  ) {
    let current = "";
    let loginRequested = false;
    const page = {
      goto: async (target: string) => {
        assert.ok(target === guardUrl || target === loginUrl);
        const guard = target === guardUrl;
        if (!guard) loginRequested = true;
        current = guard ? guardUrl : url;
        return {
          status: () => (guard ? 200 : status),
          request: () => ({
            redirectedFrom: () => (!guard && redirected ? {} : null),
          }),
        };
      },
      url: () => current,
      getByText: (marker: string, options: { exact: boolean }) => {
        assert.equal(marker, STAGING_BILLING_VERIFIED_MARKER);
        assert.equal(options.exact, true);
        return {
          waitFor: async () => {
            if (!isolation) throw new Error("Missing isolation marker");
          },
        };
      },
    } as unknown as Page;
    return { page, loginRequested: () => loginRequested };
  }

  await openReviewedStagingLogin(mockPage(200, false, loginUrl).page, env);
  for (const { page } of [
    mockPage(403, false, loginUrl),
    mockPage(200, true, loginUrl),
    mockPage(200, false, `${origin}/other`),
    mockPage(200, false, "https://other.example.com/login"),
  ]) {
    await assert.rejects(openReviewedStagingLogin(page, env), /expected page/);
  }

  const unverified = mockPage(200, false, loginUrl, false);
  await assert.rejects(
    openReviewedStagingLogin(unverified.page, env),
    /Missing isolation marker/,
  );
  assert.equal(unverified.loginRequested(), false);
});

test("staff sign-in accepts the staging workspace picker", () => {
  const base = new URL(origin);
  const clinic = "/clinic/10000000-0000-4000-8000-000000000001";
  for (const path of ["/clinics", clinic, clinic + "/billing?required=1"]) {
    assert.ok(isStagingStaffLanding(new URL(path, base), base));
  }
  for (const path of [
    "/login",
    "/clinics/other",
    "https://other.example.com/clinics",
  ]) {
    assert.equal(isStagingStaffLanding(new URL(path, base), base), false);
  }
});

test("protected Preview access sends the credential only to its guard request", async () => {
  const preview = new URL(
    "https://dental-flow-fixture-piuushhh-07s-projects.vercel.app/",
  );
  const guardUrl = new URL("/staging/billing-walkthrough", preview).href;
  const calls: Array<{
    url: string;
    options: { headers?: Record<string, string>; maxRedirects: number };
  }> = [];
  const context = {
    request: {
      async get(url: string, options: (typeof calls)[number]["options"]) {
        calls.push({ url, options });
        return {
          status: () => (calls.length === 1 ? 302 : 200),
          dispose: async () => {},
        };
      },
    },
  } as unknown as BrowserContext;

  await assert.rejects(
    openProtectedStagingPreview(context, new URL(origin), "fixture"),
    /reviewed Preview/,
  );
  assert.equal(calls.length, 0);
  await openProtectedStagingPreview(context, preview, "fixture");
  assert.deepEqual(
    calls.map(({ url, options }) => [
      url,
      options.maxRedirects,
      options.headers?.["x-vercel-protection-bypass"],
    ]),
    [
      [guardUrl, 0, "fixture"],
      [guardUrl, 0, undefined],
    ],
  );
});

test("staging clinic navigation rejects absolute and malformed paths", () => {
  const base = new URL(origin);
  const path = "/clinic/10000000-0000-4000-8000-000000000001";
  assert.equal(reviewedStagingClinicUrl(path, base), origin + path);
  for (const invalid of [
    "https://other.example.com" + path,
    "//other.example.com" + path,
    path + "/billing",
    path + "?next=elsewhere",
    path + "#section",
    "/clinic/" + "-".repeat(36),
    "/clinic/../login",
  ]) {
    assert.throws(() => reviewedStagingClinicUrl(invalid, base));
  }
  assert.equal(
    isStagingStaffLanding(new URL("/clinic/" + "-".repeat(36), base), base),
    false,
  );
});

test("hosted E2E dispatcher binds immutable reviewed Preview and full workflow revision", async () => {
  const { validateStagingE2eTarget } = await import("./staging-e2e-target");
  const preview =
    "https://dental-flow-1l5evo9mi-piuushhh-07s-projects.vercel.app";
  const sha = "a".repeat(40);
  const clinic = "10000000-0000-4000-8000-000000000001";
  const env = {
    E2E_REVIEWED_DEPLOYMENT_URL: preview,
    PLAYWRIGHT_BASE_URL: preview + "/",
    E2E_ALLOWED_HOST: new URL(preview).hostname,
    E2E_REVIEWED_DEPLOYMENT_SHA: sha,
    GITHUB_SHA: sha,
    VERCEL_AUTOMATION_BYPASS_SECRET: "synthetic",
    E2E_OWNER_EMAIL: "owner@example.test",
    E2E_OWNER_PASSWORD: "synthetic",
    E2E_STAFF_EMAIL: "staff@example.test",
    E2E_STAFF_PASSWORD: "synthetic",
    E2E_TEST_CLINIC_ID: clinic,
  };
  assert.equal(validateStagingE2eTarget(env), sha);

  for (const change of [
    { E2E_REVIEWED_DEPLOYMENT_SHA: "a".repeat(7) },
    { E2E_REVIEWED_DEPLOYMENT_SHA: "b".repeat(40) },
    { E2E_REVIEWED_DEPLOYMENT_URL: "https://dental-flow-brown.vercel.app" },
    {
      E2E_REVIEWED_DEPLOYMENT_URL:
        "https://dental-flow-git-master-piuushhh-07s-projects.vercel.app",
    },
    { E2E_REVIEWED_DEPLOYMENT_URL: preview + "?private=synthetic" },
    { PLAYWRIGHT_BASE_URL: preview.replace("1l5evo9mi", "000000000") },
    { E2E_ALLOWED_HOST: "other.test" },
    { E2E_OWNER_PASSWORD: "" },
    { E2E_STAFF_EMAIL: "OWNER@example.test" },
    { E2E_TEST_CLINIC_ID: "malformed" },
    { E2E_ALLOW_RESOURCE_MUTATIONS: "1" },
  ]) {
    assert.throws(() => validateStagingE2eTarget({ ...env, ...change }));
  }
  assert.equal(
    validateStagingE2eTarget({
      ...env,
      E2E_ALLOW_RESOURCE_MUTATIONS: "1",
      E2E_RESOURCE_TEST_CLINIC_ID: clinic,
      E2E_RESOURCE_TEST_ALLOWED_HOST: new URL(preview).hostname,
    }),
    sha,
  );
});
