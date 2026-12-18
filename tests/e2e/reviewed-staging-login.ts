import { expect } from "@playwright/test";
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

const clinicPathPattern =
  /^\/clinic\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function reviewedStagingClinicUrl(clinicPath: string, origin: URL) {
  if (!clinicPathPattern.test(clinicPath)) {
    throw new Error(
      "Staging browser requires the exact synthetic clinic path.",
    );
  }
  return new URL(clinicPath, origin).href;
}

export function isStagingStaffLanding(url: URL, origin: URL) {
  return (
    url.origin === origin.origin &&
    (url.pathname === "/clinics" ||
      clinicPathPattern.test(url.pathname.replace(/\/billing$/, "")))
  );
}

export async function openStagingStaffClinic(page: Page, clinicPath: string) {
  const origin = reviewedStagingOrigin(process.env);
  const clinicUrl = reviewedStagingClinicUrl(clinicPath, origin);
  await expect(page).toHaveURL((url) => isStagingStaffLanding(url, origin), {
    timeout: 30_000,
  });
  // Staff with multiple memberships may land on the workspace picker.
  if (page.url() !== clinicUrl) await page.goto(clinicUrl);
  await expect(
    page,
    "The dedicated staging STAFF account needs access to the configured clinic with an eligible subscription.",
  ).toHaveURL(clinicUrl);
  await expect(page.getByText("Clinic staff", { exact: true })).toBeVisible();
}
