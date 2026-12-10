import type { Page } from "@playwright/test";

export async function openReviewedStagingLogin(page: Page) {
  const base = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "");
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.port ||
    base.pathname !== "/" ||
    base.search ||
    base.hash ||
    base.hostname !== process.env.E2E_ALLOWED_HOST ||
    base.hostname === "dental-flow-brown.vercel.app"
  ) {
    throw new Error("Staging login requires the dedicated HTTPS origin.");
  }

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
