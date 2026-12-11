import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createPrismaClient } from "../src/lib/db/prisma-client";
import { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";
import { TRIAL_DURATION } from "../src/features/billing/lib/trial-window";
import { isRazorpayCheckoutUrl } from "../src/features/billing/lib/razorpay-signature";

import { storedTrialConsentSchema } from "../src/features/billing/lib/trial-consent";
import { isStagingWebhookTarget } from "../src/features/billing/lib/staging-webhook-target";
import {
  openProtectedStagingPreview,
  verifyStagingBillingPreview,
} from "./staging-billing-preview";
import {
  StagingWebhookPreflightError,
  verifyStagingWebhookReceiver,
} from "./staging-webhook-preflight";
import { openReviewedStagingLogin } from "../tests/e2e/reviewed-staging-login";
import {
  verifyProviderCommercialPlan,
  verifyStoredCommercialPlan,
} from "./staging-plan-evidence";

function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}

async function main() {
  // The operator must review the immutable preview and its environment first.
  assert.equal(required("APPROVE_STAGING_AUTOPAY_WALKTHROUGH"), "true");
  const retainMandate = process.env.APPROVE_STAGING_RETAIN_MANDATE === "true";
  const origin = new URL(required("REVIEWED_STAGING_PREVIEW_URL"));
  assert.match(
    origin.origin,
    /^https:\/\/dental-flow-[a-z0-9]+-piuushhh-07s-projects\.vercel\.app$/,
  );
  assert.equal(origin.href, origin.origin + "/");
  const project = "zlloccntplmjtmqpntiy";
  const connection = new URL(required("STAGING_DATABASE_URL"));
  const key = required("RAZORPAY_KEY_ID");
  assert.ok(isStagingWebhookTarget(connection.href, key));
  const selected = DENTALFLOW_COMMERCIAL_PLANS.find(
    (plan) => plan.code === required("BILLING_TEST_PLAN_CODE"),
  );
  assert.ok(selected, "Choose one of the six commercial plan codes");
  const auth = Buffer.from(
    key + ":" + required("RAZORPAY_KEY_SECRET"),
  ).toString("base64");
  const email = required("BILLING_TEST_OWNER_EMAIL");
  const password = required("BILLING_TEST_OWNER_PASSWORD");
  const db = createPrismaClient(connection.href);
  async function provider(path: string) {
    const response = await fetch("https://api.razorpay.com/v1/" + path, {
      headers: { Authorization: "Basic " + auth },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    assert.ok(response.ok, "Razorpay Test Mode lookup failed");
    return response.json();
  }

  try {
    const browser = await chromium.launch({ headless: false });
    try {
      const page = await browser.newPage();
      const previewSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      if (previewSecret) {
        await openProtectedStagingPreview(
          page.context(),
          origin,
          previewSecret,
        );
      }
      await verifyStagingBillingPreview(page, origin);
      await verifyStagingWebhookReceiver();

      const supabase = createClient(
        `https://${project}.supabase.co`,
        required("STAGING_SUPABASE_ANON_KEY"),
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const login = await supabase.auth.signInWithPassword({ email, password });
      assert.ok(
        !login.error && login.data.user,
        "Staging must recognize the dedicated synthetic owner",
      );
      assert.ok(
        login.data.user.email_confirmed_at,
        "The dedicated synthetic owner must have a verified email",
      );
      const userId = login.data.user.id;
      assert.equal(
        await db.clinicMembership.count({ where: { userId } }),
        0,
        "Use a fresh confirmed synthetic owner",
      );
      assert.equal(
        await db.billingTrialClaim.count({ where: { ownerId: userId } }),
        0,
      );
      for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
        const version = await db.billingPlanVersion.findFirstOrThrow({
          where: { code: plan.code, availableForSale: true },
          orderBy: { version: "desc" },
        });
        const id = verifyStoredCommercialPlan(plan, version);
        const remote = await provider("plans/" + encodeURIComponent(id));
        verifyProviderCommercialPlan(plan, id, remote);
      }

      await openReviewedStagingLogin(page, {
        PLAYWRIGHT_BASE_URL: origin.origin,
        E2E_ALLOWED_HOST: origin.hostname,
      });
      await page.getByRole("textbox", { name: "Email address" }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(origin.origin + "/onboarding");
      const name = "Synthetic billing " + randomUUID();
      await page.getByLabel("Clinic name").fill(name);
      await page.getByLabel("Clinic phone").fill("9990000123");
      await page
        .getByRole("button", { name: "Create clinic workspace" })
        .click();
      await expect(page).toHaveURL(/\/clinic\/[\da-f-]+\/billing/);
      const clinic = await db.clinic.findFirstOrThrow({
        where: {
          name,
          memberships: { some: { userId, role: "OWNER", active: true } },
        },
      });
      const home = origin.origin + "/clinic/" + clinic.id;
      const billingRequired = home + "/billing?required=1";
      assert.equal(
        new URL(page.url()).pathname,
        new URL(home + "/billing").pathname,
      );
      const card = (tier: string) =>
        page.locator("article").filter({
          has: page.getByRole("heading", { name: tier, exact: true }),
        });
      for (const [label, interval] of [
        ["Yearly", "YEAR"],
        ["Monthly", "MONTH"],
      ]) {
        await page.getByRole("button", { name: label, exact: true }).click();
        for (const plan of DENTALFLOW_COMMERCIAL_PLANS.filter(
          (p) => p.interval === interval,
        )) {
          await expect(card(plan.displayName)).toContainText(
            (plan.amountMinor / 100).toLocaleString("en-IN"),
          );
        }
      }
      await page
        .getByRole("button", {
          name: selected.interval === "YEAR" ? "Yearly" : "Monthly",
          exact: true,
        })
        .click();
      const planCard = card(selected.displayName);
      await planCard
        .getByRole("button", { name: "Review 7-day free trial" })
        .click();
      await expect(planCard.getByText("Payment terms")).toBeVisible();
      const authorize = planCard.getByRole("button", {
        name: "Authorize AutoPay",
      });
      await expect(authorize).toBeDisabled();
      await planCard.getByRole("checkbox").check();
      await expect(authorize).toBeEnabled();
      await authorize.click();

      const link = page
        .getByRole("link", { name: /Continue (to )?provider checkout/ })
        .first();
      await expect(link).toBeVisible();
      const url = await link.getAttribute("href");
      assert.ok(url && isRazorpayCheckoutUrl(url));
      const reservation = await db.clinicSubscription.findFirstOrThrow({
        where: { clinicId: clinic.id, status: "CHECKOUT_PENDING" },
        include: { planVersion: true },
      });
      assert.equal(reservation.planVersion.code, selected.code);
      assert.equal(reservation.trialStartedAt, null);
      assert.ok(reservation.checkoutExpiresAt && reservation.trialEndsAt);
      assert.equal(
        +reservation.trialEndsAt - +reservation.checkoutExpiresAt,
        TRIAL_DURATION,
      );
      const claim = await db.billingTrialClaim.findUniqueOrThrow({
        where: { ownerId: userId },
      });
      assert.equal(claim.clinicId, clinic.id);
      const consent = storedTrialConsentSchema.parse(claim.consent);
      assert.equal(consent.subscriptionId, reservation.id);
      assert.equal(consent.planVersionId, reservation.planVersionId);
      assert.equal(consent.amountMinor, selected.amountMinor);
      assert.equal(consent.interval, selected.interval);
      assert.equal(consent.checkoutExpiresAt, +reservation.checkoutExpiresAt);
      assert.equal(consent.firstChargeAt, +reservation.trialEndsAt);
      const providerId = reservation.providerSubscriptionId;
      assert.ok(providerId);
      const providerPath = "subscriptions/" + encodeURIComponent(providerId);
      const remote = await provider(providerPath);
      assert.equal(remote.notes.local_subscription_id, reservation.id);
      assert.equal(remote.plan_id, reservation.planVersion.providerPlanId);
      assert.equal(remote.start_at * 1000, consent.firstChargeAt);
      assert.equal(remote.expire_by * 1000, consent.checkoutExpiresAt);
      assert.equal(remote.short_url, url);
      await page.goto(home);
      await expect(page).toHaveURL(billingRequired);

      console.log(
        "Authorize using Razorpay TEST credentials only, before the deadline.",
      );
      const checkout = await browser.newPage();
      await checkout.goto(url);
      const read = () =>
        db.clinicSubscription.findUniqueOrThrow({
          where: { id: reservation.id },
        });
      await expect
        .poll(async () => (await read()).status, {
          timeout: 600000,
          intervals: [5000],
        })
        .toBe("TRIALING");
      const trial = await read();
      assert.ok(trial.trialStartedAt && trial.trialEndsAt);
      assert.ok(+trial.trialStartedAt <= consent.checkoutExpiresAt);
      assert.ok(+trial.trialEndsAt - +trial.trialStartedAt >= TRIAL_DURATION);
      const trialStartedAt = trial.trialStartedAt;
      assert.equal((await provider(providerPath)).status, "authenticated");
      const countProcessedMandateEvents = (
        eventType: "subscription.authenticated" | "subscription.cancelled",
        eventCreatedAt: Date | { gte: Date; lt: Date },
      ) =>
        db.billingWebhookEvent.count({
          where: {
            status: "PROCESSED",
            eventType,
            eventCreatedAt,
            payload: { path: ["subscription", "id"], equals: providerId },
          },
        });
      await expect
        .poll(
          () =>
            countProcessedMandateEvents(
              "subscription.authenticated",
              trialStartedAt,
            ),
          { timeout: 120_000, intervals: [2_000, 5_000] },
        )
        .toBeGreaterThan(0);
      const assertNoSubscriptionPayments = async () => {
        assert.equal(
          await db.billingPayment.count({
            where: { subscriptionId: reservation.id },
          }),
          0,
        );
        const current = await provider(providerPath);
        assert.equal(current.paid_count, 0);
      };
      await assertNoSubscriptionPayments();
      await page.goto(home);
      await expect(page).toHaveURL(home);

      if (retainMandate) {
        console.log(
          "Authorized test mandate retained with explicit approval. " +
            "Run the read-only charge evidence verifier after scheduled charges.",
        );
        return;
      }

      // Cancel this synthetic test before its first scheduled subscription fee.
      assert.ok(Date.now() < consent.firstChargeAt);
      await page.goto(home + "/billing");
      await page
        .getByRole("button", { name: "Cancel subscription", exact: true })
        .click();
      await page.getByRole("button", { name: "Confirm cancellation" }).click();
      await expect.poll(async () => (await read()).status).toBe("CANCELLED");
      assert.equal((await provider(providerPath)).status, "cancelled");
      await expect
        .poll(
          () =>
            countProcessedMandateEvents("subscription.cancelled", {
              gte: trialStartedAt,
              lt: new Date(consent.firstChargeAt),
            }),
          { timeout: 120_000, intervals: [2_000, 5_000] },
        )
        .toBeGreaterThan(0);
      await assertNoSubscriptionPayments();
      await page.goto(home);
      await expect(page).toHaveURL(billingRequired);
      await expect(
        page.getByRole("button", { name: "Review 7-day free trial" }),
      ).toHaveCount(0);
      console.log(
        "Passed hosted test-mode plan catalogue, selected mandate, and cancellation. First charge and renewal remain unverified.",
      );
    } finally {
      await browser.close();
    }
  } finally {
    await db.$disconnect();
  }
}
void main().catch((error: unknown) => {
  console.error(
    error instanceof StagingWebhookPreflightError
      ? error.message
      : error instanceof Error
        ? error.name
        : "Walkthrough failed",
  );
  process.exitCode = 1;
});
