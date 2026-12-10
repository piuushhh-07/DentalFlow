import type { Page } from "@playwright/test";
import { STAGING_BILLING_VERIFIED_MARKER } from "../src/features/billing/lib/staging-webhook-target";

const PREVIEW_TIMEOUT_MS = 20_000;

export async function verifyStagingBillingPreview(page: Page, origin: URL) {
  const guardUrl = new URL("/staging/billing-walkthrough", origin).href;
  const response = await page.goto(guardUrl, { timeout: PREVIEW_TIMEOUT_MS });
  if (
    response?.status() !== 200 ||
    page.url() !== guardUrl ||
    response.request().redirectedFrom()
  ) {
    throw new Error(
      "Reviewed billing Preview did not expose the staging guard.",
    );
  }
  await page
    .getByText(STAGING_BILLING_VERIFIED_MARKER, { exact: true })
    .waitFor({ state: "visible", timeout: PREVIEW_TIMEOUT_MS });
}
