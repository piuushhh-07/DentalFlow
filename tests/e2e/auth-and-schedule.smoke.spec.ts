import { checkClinicHelp } from "./check-clinic-help";
import { expectClinicDenial } from "./expect-clinic-denial";
import type { Page } from "@playwright/test";

import { expect, test } from "./protected-staging-fixture";

import {
  openReviewedStagingLogin,
  openStagingStaffClinic,
} from "./reviewed-staging-login";

const email = process.env.E2E_OWNER_EMAIL;
const password = process.env.E2E_OWNER_PASSWORD;
const expectedClinicId = process.env.E2E_TEST_CLINIC_ID;

async function signIn(
  page: Page,
  email: string,
  password: string,
  clinicPath: string,
  role: "OWNER" | "STAFF" = "OWNER",
) {
  await openReviewedStagingLogin(page);

  const emailField = page.getByRole("textbox", { name: "Email address" });
  await expect(emailField).toBeVisible({ timeout: 20_000 });
  await emailField.fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  if (role === "STAFF") {
    await openStagingStaffClinic(page, clinicPath);
    return;
  }
  await expect(page).toHaveURL(
    new URL(clinicPath, process.env.PLAYWRIGHT_BASE_URL).href,
    { timeout: 30_000 },
  );
}

test("owner can open guided setup and schedule resource controls (read-only)", async ({
  page,
}) => {
  test.skip(
    !email || !password || !expectedClinicId,
    "Set owner credentials and E2E_TEST_CLINIC_ID for the synthetic clinic.",
  );

  const clinicPath = `/clinic/${expectedClinicId}`;
  await signIn(page, email!, password!, clinicPath);

  const checklist = page.getByRole("region", { name: "Your clinic setup" });
  await expect(checklist).toBeVisible({ timeout: 20_000 });
  const resourcesStep = checklist.getByRole("link", {
    name: /Dentists and chairs/i,
  });
  await expect(resourcesStep).toHaveAttribute(
    "href",
    `${clinicPath}/setup?step=resources`,
  );
  await expect(
    checklist.getByRole("link", { name: /First patient/i }),
  ).toHaveAttribute("href", `${clinicPath}/setup?step=patient`);
  await expect(
    checklist.getByRole("link", { name: /First appointment/i }),
  ).toHaveAttribute("href", `${clinicPath}/setup?step=appointment`);
  await expect(
    checklist.getByRole("link", { name: "Manage team", exact: true }),
  ).toHaveAttribute("href", `${clinicPath}/settings/team`);

  await resourcesStep.click();
  await expect(
    page.getByRole("heading", { name: "Set up your clinic", exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("progressbar", { name: "Clinic setup essentials" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("navigation", { name: "Clinic setup steps" })
      .getByRole("link", { name: /Dentists and chairs/i }),
  ).toHaveAttribute("aria-current", "step");
  const scheduleResources = page.getByRole("link", {
    name: "Manage schedule resources",
    exact: true,
  });
  await expect(scheduleResources).toHaveAttribute(
    "href",
    `${clinicPath}/appointments#schedule-resources`,
  );
  await scheduleResources.click();
  await expect(
    page.getByRole("heading", { name: "Appointments", exact: true }),
  ).toBeVisible({ timeout: 20_000 });

  await expect(
    page.getByRole("heading", { name: "Schedule resources" }),
  ).toBeVisible();
  await checkClinicHelp(page, clinicPath);
});

const staffEmail = process.env.E2E_STAFF_EMAIL;
const staffPassword = process.env.E2E_STAFF_PASSWORD;

test("staff can use clinic operations but not owner administration", async ({
  page,
}) => {
  test.skip(
    !staffEmail || !staffPassword || !expectedClinicId,
    "Set staff credentials and E2E_TEST_CLINIC_ID for the synthetic clinic.",
  );

  const clinicPath = `/clinic/${expectedClinicId}`;
  await signIn(page, staffEmail!, staffPassword!, clinicPath, "STAFF");

  await expect(
    page.getByRole("heading", { name: "Your clinic setup", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Manage team/ })).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Billing", exact: true }),
  ).toHaveCount(0);

  const response = await page.goto(`${clinicPath}/billing`);
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Clinic subscription", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open workspace", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Recent billing records", { exact: true }),
  ).toHaveCount(0);
  // Check the serialized server-component props too, without printing the body.
  const html = await response!.text();
  expect(
    /providerSubscriptionId|providerPaymentId|checkoutUrl|providerCheckoutAttemptedAt/.test(
      html,
    ),
  ).toBe(false);
  for (const path of ["billing/history", "billing/notifications"]) {
    await expectClinicDenial(page, `${clinicPath}/${path}`);
  }

  await page.goto(`${clinicPath}/setup`);
  await expect(
    page.getByRole("heading", { name: "404", exact: true }),
  ).toBeVisible();

  await page.goto(`${clinicPath}/settings/team`);
  await expect(page).toHaveURL((url) => url.pathname === clinicPath);
  await expect(
    page.getByRole("heading", { name: "Staff access", exact: true }),
  ).toHaveCount(0);

  await expect(
    page.getByRole("link", { name: "Patient directory" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Appointments", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Appointments", exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("heading", { name: "Schedule resources" }),
  ).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 812 });
  await checkClinicHelp(page, clinicPath);
});

for (const role of ["OWNER", "STAFF"] as const) {
  test(`clinic ${role} cannot open platform administration`, async ({
    page,
  }) => {
    const account = role === "OWNER" ? email : staffEmail;
    const secret = role === "OWNER" ? password : staffPassword;
    test.skip(!account || !secret || !expectedClinicId);
    await signIn(page, account!, secret!, `/clinic/${expectedClinicId}`, role);
    for (const path of [
      "/platform-admin",
      "/platform-admin/clinics",
      "/platform-admin/receipts",
      "/platform-admin/audit",
    ]) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
    }
  });
}
