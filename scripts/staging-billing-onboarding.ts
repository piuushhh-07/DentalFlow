import { expect, type Page } from "@playwright/test";

export async function registerSyntheticClinic(page: Page, name: string) {
  const next = page.getByRole("button", { name: "Continue", exact: true });
  await page.getByLabel("Clinic name").fill(name);
  await expect(page.getByLabel("Timezone")).toHaveValue("Asia/Kolkata");
  await next.click();

  const phone = "9990000123";
  await page.getByLabel("Clinic phone").fill(phone);
  await next.click();

  const review = page.locator("form dl");
  await expect(review.getByText(name, { exact: true })).toBeVisible();
  await expect(review.getByText("+91" + phone, { exact: true })).toBeVisible();
  await expect(review.getByText("Asia/Kolkata", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Create clinic workspace", exact: true })
    .click();
}
