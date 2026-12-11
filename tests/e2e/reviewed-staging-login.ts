import type { Page } from "@playwright/test";

import { verifyStagingBillingPreview } from "../../scripts/staging-billing-preview";

export function reviewedStagingOrigin(env: Record<string, string | undefined>) {
  const base = new URL(env.PLAYWRIGHT_BASE_URL ?? "");
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.port ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    base.hostname !== env.E2E_ALLOWED_HOST ||
    base.hostname === "dental-flow-brown.vercel.app"
  ) {
    throw new Error("Staging login requires the dedicated HTTPS origin.");
  }

  return base;
}

export async function openReviewedStagingLogin(
  page: Page,
  env: Record<string, string | undefined> = process.env,
) {
  const base = reviewedStagingOrigin(env);
  await verifyStagingBillingPreview(page, base);
  const loginUrl = new URL("/login", base).href;
  const response = await page.goto(loginUrl, { timeout: 20_000 });
  if (
    response?.status() !== 200 ||
    response.request().redirectedFrom() ||
    page.url() !== loginUrl
  ) {
    throw new Error("Reviewed staging login did not return the expected page.");
  }
}
