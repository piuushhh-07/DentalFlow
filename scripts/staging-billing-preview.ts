import type { BrowserContext, Page } from "@playwright/test";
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

export async function openProtectedStagingPreview(
  context: BrowserContext,
  origin: URL,
  secret: string,
) {
  if (
    !/^https:\/\/dental-flow-[a-z0-9]+-piuushhh-07s-projects\.vercel\.app$/.test(
      origin.origin,
    ) ||
    origin.href !== origin.origin + "/"
  ) {
    throw new Error("Protection access requires a reviewed Preview.");
  }
  const guardUrl = new URL("/staging/billing-walkthrough", origin).href;
  try {
    // Use the context cookie jar, not global browser headers. Do not
    // follow redirects or send the credential to third-party origins.
    const response = await context.request.get(guardUrl, {
      headers: {
        "x-vercel-protection-bypass": secret,
        "x-vercel-set-bypass-cookie": "true",
      },
      maxRedirects: 0,
      timeout: PREVIEW_TIMEOUT_MS,
    });
    const status = response.status();
    await response.dispose();
    if (status !== 200 && (status < 300 || status >= 400)) {
      throw new Error("Protection access rejected.");
    }
    const probe = await context.request.get(guardUrl, {
      maxRedirects: 0,
      timeout: PREVIEW_TIMEOUT_MS,
    });
    const ready = probe.status() === 200;
    await probe.dispose();
    if (!ready) throw new Error("Protection cookie not accepted.");
  } catch {
    // Never surface a request error containing a credential or cookie.
    throw new Error(
      "Could not establish protected staging browser access. Verify the Vercel automation secret and reviewed Preview.",
    );
  }
}
