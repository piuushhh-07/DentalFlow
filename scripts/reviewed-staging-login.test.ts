import assert from "node:assert/strict";
import { test } from "node:test";

import type { Page } from "@playwright/test";

import {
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
  const loginUrl = `${origin}/login`;
  function mockPage(status: number, redirected: boolean, url: string) {
    return {
      goto: async (target: string) => {
        assert.equal(target, loginUrl);
        return {
          status: () => status,
          request: () => ({
            redirectedFrom: () => (redirected ? {} : null),
          }),
        };
      },
      url: () => url,
    } as unknown as Page;
  }

  await openReviewedStagingLogin(mockPage(200, false, loginUrl), env);
  for (const page of [
    mockPage(403, false, loginUrl),
    mockPage(200, true, loginUrl),
    mockPage(200, false, `${origin}/other`),
    mockPage(200, false, "https://other.example.com/login"),
  ]) {
    await assert.rejects(openReviewedStagingLogin(page, env), /expected page/);
  }
});
