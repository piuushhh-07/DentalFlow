import { expect, test } from "@playwright/test";

const routes = [
  "/product",
  "/product/features",
  "/product/pricing",
  "/product/demo",
  "/product/faq",
  "/product/contact",
  "/product/legal/privacy",
];

for (const width of [320, 375, 768, 1440]) {
  test("marketing pages fit viewport " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await page.goto(route);
      await expect(page.getByRole("main")).toBeVisible();
      const fits = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      );
      expect(fits, route).toBe(true);
    }
  });
}

test("mobile menu and pricing controls are usable", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/product");
  await page.locator("summary").filter({ hasText: "Menu" }).click();
  const nav = page.getByRole("navigation", {
    name: "Mobile product navigation",
  });
  await expect(nav).toBeVisible();
  await nav.getByRole("link", { name: "Pricing" }).click();
  await expect(page).toHaveURL(/\/product\/pricing$/);
  await page.getByRole("button", { name: "Yearly" }).click();
  await expect(page.getByRole("button", { name: "Yearly" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText("Billed yearly in full")).toHaveCount(3);
});

test("desktop navigation exposes the current page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/product/features");
  const nav = page.getByRole("navigation", { name: "Product navigation" });
  await expect(nav.getByRole("link", { name: "Features" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
