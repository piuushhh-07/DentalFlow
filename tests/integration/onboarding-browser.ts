import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import { exerciseOperatorSignIn } from "./operator-browser";
import { checkClinicHelp } from "../e2e/check-clinic-help";
import { expectClinicDenial } from "../e2e/expect-clinic-denial";
import { createPrismaClient } from "../../src/lib/db/prisma-client";
import { DENTALFLOW_COMMERCIAL_PLANS } from "../../src/features/billing/lib/billing-commercial-plans";
import { registerSyntheticClinic } from "../../scripts/staging-billing-onboarding";

const app = "http://127.0.0.1:3179";
const auth = "http://127.0.0.1:54321";
const env = process.env;

// This suite creates fixtures. Only run in the local Supabase job, never
// against the staging browser target or an arbitrary connection string.
function localTarget() {
  const database = env.DENTALFLOW_TEST_DATABASE_URL;
  if (
    env.DENTALFLOW_TEST_LOCAL !== "true" ||
    env.DENTALFLOW_TEST_DATABASE_CONFIRMATION !==
      "I-UNDERSTAND-THIS-IS-A-DISPOSABLE-TEST-PROJECT" ||
    !database ||
    !/^postgres(?:ql)?:\/\/postgres:[a-zA-Z0-9_-]+@127\.0\.0\.1:54322\/postgres$/.test(
      database,
    ) ||
    env.DATABASE_URL !== database ||
    env.DIRECT_URL !== database ||
    env.DENTALFLOW_TEST_SUPABASE_URL !== auth ||
    env.NEXT_PUBLIC_SUPABASE_URL !== auth ||
    !env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY !==
      env.DENTALFLOW_TEST_SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_DENTALFLOW_DEMO_MODE !== "false" ||
    env.DENTALFLOW_PLATFORM_ADMIN_ENABLED !== "true" ||
    !env.DENTALFLOW_TEST_OPERATOR_ID ||
    env.DENTALFLOW_PLATFORM_ADMIN_USER_IDS !==
      env.DENTALFLOW_TEST_OPERATOR_ID ||
    env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ||
    env.PLAYWRIGHT_BASE_URL ||
    env.VERCEL ||
    env.RAZORPAY_KEY_ID ||
    env.RAZORPAY_KEY_SECRET ||
    env.RAZORPAY_WEBHOOK_SECRET
  )
    throw new Error(
      "Expected the isolated local integration stack without a payment provider.",
    );
  return database;
}

async function signIn(browser: Browser, role: "OWNER" | "STAFF") {
  const email = env[`DENTALFLOW_TEST_${role}_EMAIL`];
  const password = env[`DENTALFLOW_TEST_${role}_PASSWORD`];
  if (!password || email !== `browser-${role.toLowerCase()}@example.com`) {
    throw new Error("Missing disposable browser account.");
  }
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (route) => {
    const origin = new URL(route.request().url()).origin;
    return origin === app || origin === auth ? route.continue() : route.abort();
  });
  await page.goto(app + "/login");
  await expect(page).toHaveURL(app + "/login");
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(app + "/onboarding", { timeout: 30_000 });
  return page;
}

async function completeResourceSetup(owner: Page, home: string) {
  const checklist = owner.getByRole("region", { name: "Your clinic setup" });
  const progress = owner.getByRole("progressbar", {
    name: "Clinic setup essentials",
  });
  await owner.goto(home);
  await expect(
    owner.getByRole("heading", { name: "Welcome, Synthetic local onboarding" }),
  ).toBeVisible();
  await expect(progress).toHaveAttribute("value", "0");
  await expect(progress).toHaveAttribute("max", "2");
  await checklist.getByRole("link", { name: "Continue guided setup" }).click();
  await expect(owner).toHaveURL(home + "/setup");
  await owner
    .getByLabel("Dentist name", { exact: true })
    .fill("Synthetic Dentist");
  await owner.getByRole("button", { name: "Add dentist", exact: true }).click();
  await expect(progress).toHaveAttribute("value", "1", { timeout: 15_000 });
  await owner
    .getByRole("link", { name: "Continue later", exact: true })
    .click();
  await expect(owner).toHaveURL(home);
  await owner.setViewportSize({ width: 375, height: 812 });
  await owner.reload();
  await expect(progress).toHaveAttribute("value", "1");
  await owner
    .getByRole("link", { name: "Set up a treatment chair", exact: true })
    .click();
  await owner
    .getByLabel("Chair label", { exact: true })
    .fill("Synthetic Chair");
  await owner.getByRole("button", { name: "Add chair", exact: true }).click();
  await expect(progress).toHaveAttribute("value", "2", { timeout: 15_000 });
  await expect(
    owner.getByText("Clinic setup complete!", { exact: true }),
  ).toBeVisible();
  await owner
    .getByRole("link", { name: "Open dashboard", exact: true })
    .click();
  await expect(owner).toHaveURL(home);
  await expect(
    checklist.getByText("Clinic setup complete!", { exact: true }),
  ).toBeVisible();
  await expect(
    owner.getByRole("heading", { name: /Welcome, Synthetic/ }),
  ).toHaveCount(0);
  await expect(
    checklist.getByRole("link", { name: "Manage team" }),
  ).toHaveAttribute("href", new URL(home).pathname + "/settings/team");
  await expect(
    checklist.getByRole("link", { name: "Set up booking" }),
  ).toHaveAttribute(
    "href",
    new URL(home).pathname + "/appointments#online-booking",
  );
  await checklist
    .getByRole("link", { name: /First patient.*Optional/i })
    .click();
  for (const [step, action] of [
    ["patient", "Add a patient"],
    ["appointment", "Open calendar"],
    ["team", "Manage staff access"],
  ]) {
    await expect(owner).toHaveURL(home + "/setup?step=" + step);
    await expect(progress).toHaveAttribute("value", "2");
    await expect(
      owner.getByRole("link", { name: action, exact: true }),
    ).toBeVisible();
    if (step !== "team")
      await owner
        .getByRole("link", { name: "Skip optional step", exact: true })
        .click();
  }
  await owner.setViewportSize({ width: 1280, height: 800 });
  await owner.goto(home + "/setup");
  await expect(progress).toHaveAttribute("value", "2");
  await owner.reload();
  await expect(progress).toHaveAttribute("value", "2");
  await expect(
    owner.getByText("Clinic setup complete!", { exact: true }),
  ).toBeVisible();
}

const database = localTarget();
if (!process.argv.includes("--check-target")) {
  test(
    "real sign-in, one clinic, six prices and immediate revocation in the same staff session",
    { timeout: 120_000 },
    async (t) => {
      const db = createPrismaClient(database);
      t.after(() => db.$disconnect());
      const browser = await chromium.launch();
      t.after(() => browser.close());
      await db.billingPlanVersion.createMany({
        data: DENTALFLOW_COMMERCIAL_PLANS.map((plan) => ({
          code: plan.code,
          displayName: plan.displayName,
          version: 10000,
          amountMinor: plan.amountMinor,
          interval: plan.interval,
          intervalCount: plan.intervalCount,
          totalBillingCycles: plan.totalBillingCycles,
          entitlements: plan.entitlements,
          availableForSale: true,
          providerPlanId: "plan_local_" + plan.code,
        })),
      });

      const owner = await signIn(browser, "OWNER");
      await registerSyntheticClinic(owner, "Synthetic local onboarding");
      await expect(owner).toHaveURL(
        /^http:\/\/127\.0\.0\.1:3179\/clinic\/[a-f0-9-]{36}\/billing\?required=1$/,
        { timeout: 30_000 },
      );
      const billing = owner.url();
      const clinicId = new URL(billing).pathname.split("/")[2];
      const home = `${app}/clinic/${clinicId}`;
      const ownerHeading = "Find the right plan for your clinic";
      await expect(
        owner.getByRole("heading", { name: ownerHeading }),
      ).toBeVisible();
      for (const [label, interval] of [
        ["Yearly", "YEAR"],
        ["Monthly", "MONTH"],
      ]) {
        await owner.getByRole("button", { name: label, exact: true }).click();
        for (const plan of DENTALFLOW_COMMERCIAL_PLANS.filter(
          (p) => p.interval === interval,
        )) {
          const card = owner.locator("article").filter({
            has: owner.getByRole("heading", {
              name: plan.displayName,
              exact: true,
            }),
          });
          await expect(card).toContainText(
            (plan.amountMinor / 100).toLocaleString("en-IN"),
          );
        }
      }
      for (const path of [
        app + "/onboarding",
        home,
        home + "/patients",
        home + "/setup",
      ]) {
        await owner.goto(path);
        await expect(owner).toHaveURL(billing);
      }
      const profile = await db.userProfile.findUniqueOrThrow({
        where: { normalizedEmail: "browser-owner@example.com" },
      });
      assert.equal(
        await db.clinic.count({ where: { onboardingUserId: profile.id } }),
        1,
      );
      assert.equal(
        await db.clinicMembership.count({
          where: {
            clinicId,
            userId: profile.id,
            role: "OWNER",
            active: true,
            revokedAt: null,
          },
        }),
        1,
      );
      assert.equal(
        await db.clinicSubscription.count({ where: { clinicId } }),
        0,
      );
      assert.equal(
        await db.billingTrialClaim.count({ where: { ownerId: profile.id } }),
        0,
      );

      const staff = await signIn(browser, "STAFF");
      await expectClinicDenial(staff, billing);
      const second = await db.userProfile.findUniqueOrThrow({
        where: { normalizedEmail: "browser-staff@example.com" },
      });
      const member = await db.clinicMembership.create({
        data: { clinicId, userId: second.id, role: "STAFF" },
      });
      await staff.goto(billing);
      await expect(
        staff.getByRole("heading", {
          name: "Clinic subscription",
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        staff.getByRole("heading", { name: ownerHeading }),
      ).toHaveCount(0);
      for (const [path, title] of [
        ["history", "Subscription payment history"],
        ["notifications", "Billing notifications"],
      ]) {
        const url = home + "/billing/" + path;
        await owner.goto(url);
        await expect(
          owner.getByRole("heading", { name: title, exact: true }),
        ).toBeVisible();
        await expectClinicDenial(staff, url);
      }
      await checkClinicHelp(owner, home);
      await staff.setViewportSize({ width: 375, height: 812 });
      await checkClinicHelp(staff, home);
      await owner.goto(billing);
      // Unlike a streamed page, a denied download must have an HTTP 404.
      const download = await staff.request.get(
        home + "/billing/history/10000000-0000-4000-8000-000000000001/record",
        { maxRedirects: 0 },
      );
      try {
        assert.equal(download.status(), 404);
        assert.equal(download.headers()["content-disposition"], undefined);
      } finally {
        await download.dispose();
      }
      await db.clinicMembership.update({
        where: { id: member.id },
        data: { active: false, revokedAt: new Date() },
      });
      await expectClinicDenial(staff, billing);
      await expectClinicDenial(staff, home);
      await expectClinicDenial(staff, home + "/setup");
      await expectClinicDenial(staff, home + "/support");
      await expect(
        staff.getByRole("searchbox", {
          name: "Search help and common questions",
        }),
      ).toHaveCount(0);
      await staff.goto(app + "/onboarding");
      await expect(staff).toHaveURL(app + "/onboarding");
      await owner.reload();
      await expect(
        owner.getByRole("heading", { name: ownerHeading }),
      ).toBeVisible();

      // This isolated entitlement fixture is not provider or payment evidence.
      const plan = await db.billingPlanVersion.findFirstOrThrow({
        where: { code: "PROFESSIONAL_MONTHLY", version: 10000 },
      });
      const subscription = await db.clinicSubscription.create({
        data: {
          clinicId,
          planVersionId: plan.id,
          status: "ACTIVE",
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 86_400_000),
        },
      });
      await completeResourceSetup(owner, home);
      await owner.goto(app + "/platform-admin");
      await expect(owner).toHaveURL(app + "/platform-admin/sign-in");
      assert.equal(await db.patient.count({ where: { clinicId } }), 0);
      assert.equal(await db.appointment.count({ where: { clinicId } }), 0);
      await expectClinicDenial(staff, home + "/setup");

      const starter = await db.billingPlanVersion.findFirstOrThrow({
        where: { code: "STARTER_MONTHLY", version: 10000 },
      });
      await db.clinicSubscription.update({
        where: { id: subscription.id },
        data: { planVersionId: starter.id },
      });
      await owner.goto(home);
      const checklist = owner.getByRole("region", {
        name: "Your clinic setup",
      });
      await expect(checklist).toBeVisible();
      await expect(
        checklist.getByRole("link", { name: "Set up booking" }),
      ).toHaveCount(0);
      await db.clinicSubscription.update({
        where: { id: subscription.id },
        data: { status: "CANCELLED", cancelledAt: new Date() },
      });
      await owner.goto(home + "/setup");
      await expect(owner).toHaveURL(billing);
    },
  );

  test(
    "operator MFA, cookie separation, audited access and immediate grant revocation",
    { timeout: 120_000 },
    async (t) => {
      const db = createPrismaClient(database);
      t.after(() => db.$disconnect());
      const browser = await chromium.launch();
      t.after(() => browser.close());
      await exerciseOperatorSignIn(browser, db);
    },
  );
}
