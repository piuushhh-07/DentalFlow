import assert from "node:assert/strict";
import test from "node:test";

import {
  approvedMarketingOrigin,
  marketingMetadata,
  marketingPaths,
  marketingRobots,
  marketingSitemap,
} from "./marketing-seo";

const enabled = {
  DENTALFLOW_MARKETING_INDEXING_ENABLED: "true",
  VERCEL_ENV: "production",
  NEXT_PUBLIC_SITE_URL: "https://dental.example.com",
};

test("marketing indexing is opt-in on production only", () => {
  for (const env of [
    {},
    { ...enabled, VERCEL_ENV: "preview" },
    { ...enabled, NEXT_PUBLIC_SITE_URL: "http://localhost:3000" },
    { ...enabled, NEXT_PUBLIC_SITE_URL: "https://example.com/clinic" },
    { ...enabled, NEXT_PUBLIC_SITE_URL: "https://user:pass@example.com" },
  ]) {
    assert.equal(approvedMarketingOrigin(env), null);
    assert.deepEqual(marketingSitemap(env), []);
    assert.deepEqual(marketingRobots(env), {
      rules: { userAgent: "*", disallow: "/" },
    });
    assert.deepEqual(
      marketingMetadata("/product", "Product", "Description", env).robots,
      { index: false, follow: false },
    );
  }
});

test("approved sitemap and metadata use only the canonical public origin", () => {
  const origin = "https://dental.example.com";
  const sitemap = marketingSitemap(enabled);
  assert.deepEqual(
    sitemap.map((entry) => entry.url),
    marketingPaths.map((path) => origin + path),
  );
  assert.equal(sitemap.length, 6);
  assert.equal(marketingRobots(enabled).sitemap, origin + "/sitemap.xml");
  const metadata = marketingMetadata(
    "/product/pricing",
    "Pricing",
    "Plan comparison",
    enabled,
  );
  assert.equal(metadata.alternates?.canonical, origin + "/product/pricing");
  assert.equal(metadata.openGraph?.url, origin + "/product/pricing");
  assert.deepEqual(metadata.robots, { index: true, follow: true });
});
