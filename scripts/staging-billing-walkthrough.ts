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
import { registerSyntheticClinic } from "./staging-billing-onboarding";
import { verifyTrialCancellation } from "./staging-charge-evidence";
import { openReviewedStagingLogin } from "../tests/e2e/reviewed-staging-login";
import {
  verifyProviderCommercialPlan,
  verifyStoredCommercialPlan,
} from "./staging-plan-evidence";

let checkpoint = "configuration";
function markCheckpoint(next: string) {
  checkpoint = next;
  console.log("Staging billing checkpoint: " + checkpoint);
}

function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}

async function main() {
  markCheckpoint("configuration");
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
    markCheckpoint("launch interactive Chromium");
    const browser = await chromium.launch({ headless: false });
    try {
      const page = await browser.newPage();
      markCheckpoint("protected Preview access and staging isolation");
      const previewSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      if (previewSecret) {
        await openProtectedStagingPreview(
          page.context(),
          origin,
          previewSecret,
        );
      }
      await verifyStagingBillingPreview(page, origin);
      markCheckpoint("unsigned receiver rejection");
      await verifyStagingWebhookReceiver();

      markCheckpoint("confirmed synthetic owner and trial eligibility");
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
      markCheckpoint("all six provider plan mappings and commercial terms");
      for (const plan of DENTALFLOW_COMMERCIAL_PLANS) {
        const version = await db.billingPlanVersion.findFirstOrThrow({
          where: { code: plan.code, availableForSale: true },
          orderBy: { version: "desc" },
        });
        const id = verifyStoredCommercialPlan(plan, version);
        const remote = await provider("plans/" + encodeURIComponent(id));
        verifyProviderCommercialPlan(plan, id, remote);
      }

      markCheckpoint("reviewed staging login");
      await openReviewedStagingLogin(page, {
        PLAYWRIGHT_BASE_URL: origin.origin,
        E2E_ALLOWED_HOST: origin.hostname,
      });
      await page.getByRole("textbox", { name: "Email address" }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(origin.origin + "/onboarding", {
        timeout: 30_000,
      });
      markCheckpoint("synthetic clinic onboarding");
      const name = "Synthetic billing " + randomUUID();
      await registerSyntheticClinic(page, name);
      await expect(page).toHaveURL(
        (url) =>
          url.origin === origin.origin &&
          /^\/clinic\/[\da-f-]{36}\/billing$/.test(url.pathname) &&
          url.search === "?required=1",
        { timeout: 30_000 },
      );
      const clinic = await db.clinic.findFirstOrThrow({
        where: {
          name,
          memberships: { some: { userId, role: "OWNER", active: true } },
        },
      });
      const home = origin.origin + "/clinic/" + clinic.id;
      const billingRequired = home + "/billing?required=1";
      await expect(page).toHaveURL(billingRequired);
      markCheckpoint("monthly and annual pricing display");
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
      markCheckpoint("trial terms and consent");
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

      markCheckpoint("provider reservation and delayed charge schedule");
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
      assert.equal(remote.id, providerId);
      assert.equal(remote.notes.clinic_id, clinic.id);
      assert.equal(remote.notes.plan_code, selected.code);
      assert.equal(
        remote.notes.plan_version,
        String(reservation.planVersion.version),
      );
      assert.equal(remote.notes.local_subscription_id, reservation.id);
      assert.equal(remote.plan_id, reservation.planVersion.providerPlanId);
      assert.equal(remote.start_at * 1000, consent.firstChargeAt);
      assert.equal(remote.expire_by * 1000, consent.checkoutExpiresAt);
      assert.equal(remote.short_url, url);
      await page.goto(home);
      await expect(page).toHaveURL(billingRequired);

      markCheckpoint("interactive Test Mode mandate authorization");
      assert.ok(Date.now() < consent.checkoutExpiresAt, "Checkout expired");
      console.log(
        "Authorize in Razorpay Test Mode before " +
          new Date(consent.checkoutExpiresAt).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          }) +
          " IST. Use only a subscription test card from https://razorpay.com/docs/payments/subscriptions/test",
      );
      const checkout = await browser.newPage();
      await checkout.goto(url);
      const read = () =>
        db.clinicSubscription.findUniqueOrThrow({
          where: { id: reservation.id },
        });
      // Future-start Test Mode authentication may have no webhook. Exercise
      // the owner action once. The runner never writes an entitlement.
      let lookupStartedAt: number | undefined;
      const verifyMandate = (current: typeof remote) => {
        assert.equal(current.id, providerId);
        assert.equal(current.status, "authenticated");
        assert.equal(current.plan_id, remote.plan_id);
        assert.deepEqual(current.notes, remote.notes);
        assert.equal(current.start_at, remote.start_at);
        assert.equal(current.expire_by, remote.expire_by);
        assert.equal(current.paid_count, 0);
      };
      await expect
        .poll(
          async () => {
            const state = await read();
            if (
              state.status === "CHECKOUT_PENDING" &&
              !lookupStartedAt &&
              Date.now() < consent.checkoutExpiresAt
            ) {
              const current = await provider(providerPath);
              if (current.status === "authenticated") {
                verifyMandate(current);
                const refresh = page.getByRole("button", {
                  name: "Refresh authorization status",
                  exact: true,
                });
                if (await refresh.isVisible()) {
                  lookupStartedAt = Date.now();
                  await refresh.click();
                }
              }
            }
            return state.status;
          },
          {
            // Allow delivery lag for an authorization made before the deadline.
            timeout:
              Math.max(0, consent.checkoutExpiresAt - Date.now()) + 120_000,
            intervals: [5000, 10000, 15000],
          },
        )
        .toBe("TRIALING");
      markCheckpoint("authenticated provider mandate and trial timing");
      const trial = await read();
      assert.ok(trial.trialStartedAt && trial.trialEndsAt);
      assert.ok(+trial.trialStartedAt <= consent.checkoutExpiresAt);
      assert.ok(+trial.trialEndsAt - +trial.trialStartedAt >= TRIAL_DURATION);
      const trialStartedAt = trial.trialStartedAt;
      assert.equal(+trial.trialEndsAt, consent.firstChargeAt);
      assert.equal(trial.providerSubscriptionId, providerId);
      verifyMandate(await provider(providerPath));
      const mandateEvent = {
        status: "PROCESSED" as const,
        processedAt: { not: null },
        payload: { path: ["subscription", "id"], equals: providerId },
      };
      if (trial.lastProviderEventCreatedAt === null) {
        assert.ok(
          lookupStartedAt && +trialStartedAt >= lookupStartedAt,
          "No matching authorization lookup",
        );
        markCheckpoint(
          "verified Test Mode lookup (no signed authorization event observed)",
        );
      } else {
        await expect
          .poll(
            () =>
              db.billingWebhookEvent.count({
                where: {
                  ...mandateEvent,
                  eventType: "subscription.authenticated",
                  eventCreatedAt: trialStartedAt,
                },
              }),
            { timeout: 120_000, intervals: [2_000, 5_000] },
          )
          .toBeGreaterThan(0);
        markCheckpoint("processed authorization webhook");
      }
      const assertNoSubscriptionPayments = async () => {
        assert.equal(
          await db.billingPayment.count({
            where: { subscriptionId: reservation.id },
          }),
          0,
        );
        const current = await provider(providerPath);
        assert.equal(current.id, providerId);
        assert.equal(current.paid_count, 0);
        return current;
      };
      await assertNoSubscriptionPayments();
      await page.goto(home);
      await expect(page).toHaveURL(home);
      await expect(
        page.getByText(/7 days left in your free trial/),
      ).toBeVisible();

      markCheckpoint("trial entitlement and no subscription fee");
      if (retainMandate) {
        console.log(
          "Authorized test mandate retained with explicit approval. " +
            "Run the read-only charge evidence verifier after scheduled charges.",
        );
        return;
      }

      markCheckpoint("provider cancellation before first subscription fee");
      // Cancel this synthetic test before its first scheduled subscription fee.
      assert.ok(Date.now() < consent.firstChargeAt);
      await page.goto(home + "/billing");
      await page
        .getByRole("button", { name: "Cancel subscription", exact: true })
        .click();
      await page.getByRole("button", { name: "Confirm cancellation" }).click();
      await expect.poll(async () => (await read()).status).toBe("CANCELLED");
      const planId = reservation.planVersion.providerPlanId;
      assert.ok(planId);
      const verifyCancellation = async () => {
        verifyTrialCancellation(
          {
            providerId,
            planId,
            trialStartedAt,
            firstChargeAt: consent.firstChargeAt,
          },
          await read(),
          await assertNoSubscriptionPayments(),
        );
        assert.deepEqual(
          await db.billingTrialClaim.findUnique({ where: { ownerId: userId } }),
          claim,
        );
        await page.goto(home);
        await expect(page).toHaveURL(billingRequired);
        await expect(card(selected.displayName)).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Review 7-day free trial" }),
        ).toHaveCount(0);
      };
      // Check access even if the signed event is delayed or never arrives.
      markCheckpoint("revoked access and no subscription fee");
      await verifyCancellation();
      markCheckpoint("waiting for processed cancellation webhook");
      await expect
        .poll(
          () =>
            db.billingWebhookEvent.count({
              where: {
                ...mandateEvent,
                eventType: "subscription.cancelled",
                eventCreatedAt: {
                  gte: trialStartedAt,
                  lt: new Date(consent.firstChargeAt),
                },
                AND: [
                  {
                    payload: {
                      path: ["subscription", "status"],
                      equals: "cancelled",
                    },
                  },
                  {
                    payload: {
                      path: ["subscription", "planId"],
                      equals: planId,
                    },
                  },
                ],
              },
            }),
          { timeout: 120_000, intervals: [2_000, 5_000] },
        )
        .toBeGreaterThan(0);
      markCheckpoint("post-webhook cancellation and access");
      await verifyCancellation();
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
  console.error("Walkthrough failed at checkpoint: " + checkpoint);
  console.error(
    error instanceof StagingWebhookPreflightError
      ? error.message
      : error instanceof Error
        ? error.name
        : "Walkthrough failed",
  );
  process.exitCode = 1;
});
