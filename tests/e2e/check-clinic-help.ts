import { expect, type Page } from "@playwright/test";

// Read-only help journey; no tickets, clinical data, or notifications submitted.
export async function checkClinicHelp(page: Page, clinicPath: string) {
  const target = new URL(clinicPath, page.url());
  target.pathname += "/support";
  await page.goto(target.href);
  await expect(page).toHaveURL(target.href);
  await expect(
    page.getByRole("heading", { name: "Help centre", exact: true }),
  ).toBeVisible();
  const search = page.getByRole("searchbox", {
    name: "Search help and common questions",
  });
  await search.fill("staff invite");
  await expect(
    page.getByRole("heading", { name: "Clinic access", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Protecting patient information" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Subscription and billing", exact: true }),
  ).toHaveAttribute("href", target.pathname.replace(/\/support$/, "/billing"));
  await expect(
    page.getByRole("link", {
      name: "Explore the fictional clinic",
      exact: true,
    }),
  ).toHaveAttribute("href", "/product/demo");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(search).toBeFocused();
  await expect(
    page.getByRole("heading", { name: "Protecting patient information" }),
  ).toBeVisible();
}
