import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";

import { registerSyntheticClinic } from "../../scripts/staging-billing-onboarding";

async function mountOnboarding(page: Page) {
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { OnboardingForm } from "@/features/onboarding/components/onboarding-form";
        createRoot(document.getElementById("root")).render(<OnboardingForm />);
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    alias: {
      "@/features/onboarding/actions": "./tests/browser/clinic-action.ts",
    },
    bundle: true,
    jsx: "automatic",
    write: false,
  });
  await page.route("**/*", (route) => route.abort());
  await page.setContent('<main id="root"></main>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
}

test("the billing runner submits the real registration wizard once after review", async ({
  page,
}) => {
  await mountOnboarding(page);
  const name = "Synthetic billing regression";
  await registerSyntheticClinic(page, name);
  const submission = page.locator("output");
  await expect(submission).toHaveCount(1);
  expect(JSON.parse(await submission.innerText())).toMatchObject({
    name,
    phoneNumber: "9990000123",
    timeZone: "Asia/Kolkata",
    contactEmail: "",
    address: "",
  });
});

test("mobile registration validates each step and preserves the draft on back", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mountOnboarding(page);
  await page.getByLabel("Clinic name").fill("x");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Clinic name")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("Clinic name")).toBeFocused();
  await page.getByLabel("Clinic name").fill("Synthetic mobile clinic");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Contact details" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Contact details" }),
  ).toBeFocused();
  await page.getByLabel("Clinic phone").fill("123");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Clinic phone")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(page.getByLabel("Clinic phone")).toBeFocused();
  await page.getByLabel("Clinic phone").fill("9990000123");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByLabel("Clinic name")).toHaveValue(
    "Synthetic mobile clinic",
  );
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("Clinic phone")).toHaveValue("9990000123");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Clinic registration progress" })
      .locator('[aria-current="step"]'),
  ).toContainText("Review");
  await expect(page.locator("output")).toHaveCount(0);
});

test("setup help searches all instructions and keeps clinic links scoped", async ({
  page,
}) => {
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { SetupHelp } from "@/components/onboarding/setup-help";
        createRoot(document.getElementById("root")).render(<SetupHelp clinicId="clinic-one" />);
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    jsx: "automatic",
    write: false,
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
  });
  await page.route("**/*", (route) => route.abort());
  await page.setContent('<main id="root"></main>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const search = page.getByRole("searchbox", { name: "Search setup help" });
  await expect(page.getByRole("listitem")).toHaveCount(6);
  await search.fill("  APPOINTMENT  review   ");
  await expect(page.getByRole("status")).toHaveText("1 guide available");
  await expect(
    page.getByRole("link", { name: /First appointment/ }),
  ).toHaveAttribute("href", "/clinic/clinic-one/setup?step=appointment");
  await search.fill("nothing-matches");
  await expect(page.getByRole("status")).toContainText("No setup guide");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(search).toBeFocused();
  await expect(page.getByRole("listitem")).toHaveCount(6);
  await expect(
    page.getByRole("link", { name: /Clinic support/ }),
  ).toHaveAttribute("href", "/clinic/clinic-one/support");
});
