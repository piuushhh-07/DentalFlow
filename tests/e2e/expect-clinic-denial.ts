import { expect, type Page } from "@playwright/test";

// A route with loading.tsx can flush a 200 before notFound() runs.
// Require an actual denial at the requested URL, even for a transport 404.
export async function expectClinicDenial(page: Page, url: string) {
  const target = new URL(url, page.url()).href;
  const response = await page.goto(target);
  if (
    !response ||
    response.request().redirectedFrom() ||
    ![200, 404].includes(response.status()) ||
    response.url() !== target
  ) {
    throw new Error("Expected a direct clinic access denial.");
  }
  await expect(
    page.getByRole("heading", { name: "404", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("This page could not be found.", { exact: true }),
  ).toBeVisible();
  expect(page.url() === target).toBe(true);

  // A hidden client control alone would not protect serialized server data.
  // Only assert a boolean to avoid printing a response in a failing job.
  const html = await response.text();
  expect(
    /providerSubscriptionId|providerPaymentId|checkoutUrl|providerCheckoutAttemptedAt|Find the right plan for your clinic|Subscription payment history|Billing notifications|Your clinic owner manages this subscription|Synthetic local onboarding/.test(
      html,
    ),
  ).toBe(false);
}
