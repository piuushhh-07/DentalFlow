import { expect, test } from "./protected-staging-fixture";

import { openReviewedStagingLogin } from "./reviewed-staging-login";

const ownerEmail = process.env.E2E_OWNER_EMAIL;
const ownerPassword = process.env.E2E_OWNER_PASSWORD;
const expectedClinicId = process.env.E2E_TEST_CLINIC_ID;

async function signInOwner(page: import("@playwright/test").Page) {
  test.skip(
    !ownerEmail || !ownerPassword || !expectedClinicId,
    "Set the dedicated staging OWNER credentials and E2E_TEST_CLINIC_ID.",
  );

  await openReviewedStagingLogin(page);
  const emailField = page.getByRole("textbox", { name: "Email address" });
  await expect(emailField).toBeVisible({ timeout: 20_000 });
  await emailField.fill(ownerEmail!);
  await page.getByLabel("Password", { exact: true }).fill(ownerPassword!);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/clinic\/[0-9a-f-]{36}(?:\?.*)?$/i, {
    timeout: 30_000,
  });
  expect(new URL(page.url()).origin).toBe(
    new URL(process.env.PLAYWRIGHT_BASE_URL!).origin,
  );
  const clinicId = page.url().match(/\/clinic\/([0-9a-f-]{36})/i)?.[1];
  expect(clinicId).toBe(expectedClinicId);
  return clinicId!;
}

test("OWNER can open clinic operations modules without changing records", async ({
  page,
}) => {
  const clinicId = await signInOwner(page);
  const routes = [
    {
      path: "appointments",
      heading: "Appointments",
    },
    {
      path: "patients",
      heading: "Patients",
    },
    {
      path: "billing",
      heading: "Billing",
    },
    {
      path: "insurance",
      heading: "Insurance management",
    },
    {
      path: "insurance/policies",
      heading: "Patient policies",
    },
    {
      path: "insurance/claims",
      heading: "Claims",
    },
    {
      path: "lab",
      heading: "Dental laboratory",
    },
    {
      path: "inventory",
      heading: "Inventory management",
    },
    {
      path: "sterilisation",
      heading: "Sterilisation & infection control",
    },
    {
      path: "equipment",
      heading: "Equipment & maintenance",
    },
    {
      path: "hr/attendance",
      heading: "Staff attendance",
    },
    {
      path: "hr/leave",
      heading: "Staff leave requests",
    },
    {
      path: "finance/cashbook",
      heading: "Daily cashbook",
    },
    {
      path: "finance/payables",
      heading: "Vendor payables",
    },
    {
      path: "finance/dentist-payouts",
      heading: "Dentist & consultant payouts",
    },
  ] as const;

  for (const route of routes) {
    await page.goto(`/clinic/${clinicId}/${route.path}`);
    await expect(
      page.getByRole("heading", { name: route.heading, exact: true }),
    ).toBeVisible({ timeout: 20_000 });
  }
});

test("OWNER can review staff invitations", async ({
  page,
}) => {
  const clinicId = await signInOwner(page);
  await page.goto(`/clinic/${clinicId}/settings/staff`);

  await expect(
    page.getByRole("heading", { name: "Staff access", exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("heading", { name: "Invite staff", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Pending invitations", exact: true }),
  ).toBeVisible();
});

test("patient portal sign-in is public in a fresh browser session", async ({
  page,
}) => {
  await page.goto("/portal");
  await expect(
    page.getByRole("heading", { name: "Patient portal", exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("button", { name: "Email me a sign-in link", exact: true }),
  ).toBeVisible();
});
