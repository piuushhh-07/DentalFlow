import assert from "node:assert/strict";
import { test } from "node:test";

import type { Page } from "@playwright/test";

import { STAGING_BILLING_VERIFIED_MARKER } from "../src/features/billing/lib/staging-webhook-target";

import {
  isStagingStaffLanding,
  openReviewedStagingLogin,
  reviewedStagingOrigin,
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
