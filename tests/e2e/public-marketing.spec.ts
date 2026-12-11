import { expect, test } from "./protected-staging-fixture";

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

test("yearly plan interest reaches registration without activating checkout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/product/pricing");
  await page.getByRole("button", { name: "Yearly" }).click();
  const professional = page.getByRole("link", {
    name: /^(Explore|Continue with) Professional$/,
  });
  await expect(professional).toHaveAttribute(
    "href",
    "/register?plan=PROFESSIONAL_ANNUAL",
  );
  const registrationOpen =
    (await professional.textContent())?.trim() === "Continue with Professional";
  await professional.click();
  await expect(page).toHaveURL(/\/register\?plan=PROFESSIONAL_ANNUAL$/);
  await expect(
    page.getByText("Plan of interest only.", { exact: false }),
  ).toBeVisible();
  const closedNotice = page.getByText(
    "New clinic registration is not open yet.",
  );
  const createAccount = page.getByRole("button", { name: "Create account" });
  if (registrationOpen) {
    await expect(createAccount).toBeVisible();
    await expect(closedNotice).toHaveCount(0);
  } else {
    await expect(closedNotice).toBeVisible();
    await expect(createAccount).toHaveCount(0);
  }
  await expect(page.getByText("₹9,999 / year")).toBeVisible();
  await page.goto("/register?plan=INVALID");
  await expect(
    page.getByText("Plan of interest only.", { exact: false }),
  ).toHaveCount(0);
});
