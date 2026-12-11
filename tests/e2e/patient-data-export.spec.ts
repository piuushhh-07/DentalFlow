import type { Page } from "@playwright/test";

import { expect, test } from "./protected-staging-fixture";

import {
  openReviewedStagingLogin,
  openStagingStaffClinic,
  reviewedStagingOrigin,
} from "./reviewed-staging-login";

const ownerEmail = process.env.E2E_OWNER_EMAIL;
const ownerPassword = process.env.E2E_OWNER_PASSWORD;
const staffEmail = process.env.E2E_STAFF_EMAIL;
const staffPassword = process.env.E2E_STAFF_PASSWORD;
const expectedClinicId = process.env.E2E_TEST_CLINIC_ID;

async function signIn(
  page: Page,
  email: string,
  password: string,
  clinicId: string,
  role: "OWNER" | "STAFF" = "OWNER",
) {
  await openReviewedStagingLogin(page);
  const emailField = page.getByRole("textbox", { name: "Email address" });
  await expect(emailField).toBeVisible({ timeout: 20_000 });
  await emailField.fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  if (role === "STAFF") {
    await openStagingStaffClinic(page, `/clinic/${clinicId}`);
    return;
  }
  await expect(page).toHaveURL(
    new URL("/clinic/" + clinicId, process.env.PLAYWRIGHT_BASE_URL).href,
    { timeout: 30_000 },
  );
}

async function openFirstPatient(page: Page, clinicId: string) {
  const listPath = `/clinic/${clinicId}/patients`;
  await page.goto(listPath);

  const patientLink = page
    .getByRole("region", { name: "Patient results", exact: true })
    .getByRole("table")
    .getByRole("link")
    .first();
  await expect(
    patientLink,
    "The synthetic clinic needs an active patient for export coverage.",
  ).toBeVisible({ timeout: 20_000 });

  const href = await patientLink.getAttribute("href");
  const patientId = href?.match(
    /\/patients\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i,
  )?.[1];
  expect(patientId, "The result must link to a patient record.").toBeDefined();
  const patientPath = `${listPath}/${patientId}`;
  expect(href).toBe(patientPath);

  await patientLink.click();
  await expect(page).toHaveURL(
    new URL(patientPath, reviewedStagingOrigin(process.env)).href,
  );
  await expect(
    page.getByRole("link", { name: "Back to patients", exact: true }),
  ).toHaveAttribute("href", listPath);
  return { patientId, exportPath: `${patientPath}/export` };
}

test("clinic OWNER can export a patient record as a private JSON attachment", async ({
  page,
}) => {
  test.skip(
    !ownerEmail || !ownerPassword || !expectedClinicId,
    "Set owner credentials and E2E_TEST_CLINIC_ID for the synthetic clinic.",
  );

  const clinicId = expectedClinicId!;
  await signIn(page, ownerEmail!, ownerPassword!, clinicId);
  const { patientId, exportPath } = await openFirstPatient(page, clinicId);

  const exportLink = page.getByRole("link", {
    name: "Export patient data",
    exact: true,
  });
  await expect(exportLink).toBeVisible();
  await expect(exportLink).toHaveAttribute("href", exportPath);

  const exportUrl = new URL(exportPath, reviewedStagingOrigin(process.env));
  const response = await page.request.get(exportUrl.href, { maxRedirects: 0 });
  expect(response.url()).toBe(exportUrl.href);
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["content-disposition"]).toContain("attachment");
  expect(response.headers()["content-type"]).toContain("application/json");

  const payload = await response.json();
  expect(payload.patient?.id).toBe(patientId);
  expect(payload.patient?.clinicId).toBe(clinicId);
  expect(payload.exportedAt).toBeTruthy();
});

test("clinic STAFF cannot export patient data through a direct request", async ({
  page,
}) => {
  test.skip(
    !staffEmail || !staffPassword || !expectedClinicId,
    "Set staff credentials and E2E_TEST_CLINIC_ID for the synthetic clinic.",
  );

  const clinicId = expectedClinicId!;
  await signIn(page, staffEmail!, staffPassword!, clinicId, "STAFF");
  const { exportPath } = await openFirstPatient(page, clinicId);
  await expect(
    page.getByRole("link", { name: "Export patient data", exact: true }),
  ).toHaveCount(0);

  const exportUrl = new URL(exportPath, reviewedStagingOrigin(process.env));
  const response = await page.request.get(exportUrl.href, { maxRedirects: 0 });
  expect(response.url()).toBe(exportUrl.href);
  expect(response.status()).toBe(403);
  expect(await response.json()).toEqual({
    error: "Owner access is required.",
  });
});
