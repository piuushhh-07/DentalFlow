import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { createPrismaClient } from "../src/lib/db/prisma-client";
import { DENTALFLOW_COMMERCIAL_PLANS } from "../src/features/billing/lib/billing-commercial-plans";
import { TRIAL_DURATION } from "../src/features/billing/lib/trial-window";
import { isRazorpayCheckoutUrl } from "../src/features/billing/lib/razorpay-signature";

import { matchesCapturedCharge } from "./staging-charge-evidence";
import { verifyStagingWebhookReceiver } from "./staging-webhook-preflight";

function required(key: string) {
  const value = process.env[key];
  if (!value) throw new Error(`Missing ${key}`);
  return value;
}

async function main() {
  // Pin the inspected immutable staging deployment. Review a new deployment before replacing it.
  const origin =
    "https://dental-flow-mkb865kx3-piuushhh-07s-projects.vercel.app";
  const project = "zlloccntplmjtmqpntiy";
  const connection = new URL(required("STAGING_DATABASE_URL"));
  assert.equal(connection.protocol, "postgresql:");
  assert.match(connection.hostname, /\.pooler\.supabase\.com$/);
  assert.equal(connection.username.split(".").at(-1), project);
  const key = required("RAZORPAY_KEY_ID");
  assert.match(key, /^rzp_test_/);
  const auth = Buffer.from(
    key + ":" + required("RAZORPAY_KEY_SECRET"),
  ).toString("base64");
  const email = required("BILLING_TEST_OWNER_EMAIL");
  const password = required("BILLING_TEST_OWNER_PASSWORD");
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
  const userId = login.data.user.id;
  const db = createPrismaClient(connection.href);
  async function provider(path: string) {
    const response = await fetch("https://api.razorpay.com/v1/" + path, {
      headers: { Authorization: "Basic " + auth },
      redirect: "error",
    });
    assert.ok(response.ok, "Razorpay Test Mode lookup failed");
    return response.json();
  }

  try {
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
      assert.ok(version.providerPlanId);
      const remote = await provider(
        "plans/" + encodeURIComponent(version.providerPlanId),
      );
      assert.equal(remote.item.currency, "INR");
      assert.equal(remote.item.amount, plan.amountMinor);
      assert.equal(
        remote.period,
        plan.interval === "MONTH" ? "monthly" : "yearly",
      );
      assert.equal(remote.interval, 1);
    }
    const browser = await chromium.launch({ headless: false });
    try {
      const page = await browser.newPage();
      await page.goto(origin + "/login");
      await expect(page).toHaveURL(origin + "/login");
      await page.getByRole("textbox", { name: "Email address" }).fill(email);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(origin + "/onboarding");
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
      const home = origin + "/clinic/" + clinic.id;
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
      await card("Starter")
        .getByRole("button", { name: "Start 7-day free trial" })
        .click();
      await expect(page).toHaveURL(home);
      await expect(
        page.getByText(/7 days left in your free trial/),
      ).toBeVisible();
      const trial = await db.clinicSubscription.findFirstOrThrow({
        where: { clinicId: clinic.id, status: "TRIALING" },
      });
      assert.equal(trial.providerSubscriptionId, null);
      assert.ok(trial.trialStartedAt && trial.trialEndsAt);
      assert.equal(+trial.trialEndsAt - +trial.trialStartedAt, TRIAL_DURATION);
      const patient = await db.patient.create({
        data: {
          clinicId: clinic.id,
          fullName: "Synthetic billing patient",
          phoneNumber: "9990000123",
          normalizedPhone: "+919990000123",
        },
      });
      const end = new Date(Date.now() - 1000);
      assert.equal(
        (
          await db.clinicSubscription.updateMany({
            where: {
              id: trial.id,
              clinicId: clinic.id,
              status: "TRIALING",
              providerSubscriptionId: null,
            },
            data: {
              trialEndsAt: end,
              trialStartedAt: new Date(+end - TRIAL_DURATION),
            },
          })
        ).count,
        1,
      );
      await page.goto(home);
      await expect(page).toHaveURL(new RegExp(home + "/billing"));
      await expect(
        page.getByRole("button", { name: "Start 7-day free trial" }),
      ).toHaveCount(0);
      assert.equal(
        await db.billingPayment.count({ where: { clinicId: clinic.id } }),
        0,
      );
      assert.ok(
        await db.patient.findUnique({
          where: { id: patient.id, clinicId: clinic.id },
        }),
      );
      await card("Starter")
        .getByRole("button", { name: "Continue to checkout" })
        .click();
      const link = page
        .getByRole("link", { name: "Continue to provider checkout" })
        .first();
      await expect(link).toBeVisible();
      const url = await link.getAttribute("href");
      assert.ok(url && isRazorpayCheckoutUrl(url));
      const paid = await db.clinicSubscription.findFirstOrThrow({
        where: { clinicId: clinic.id, status: "CHECKOUT_PENDING" },
      });
      const providerId = paid.providerSubscriptionId;
      assert.ok(providerId);
      const remote = await provider(
        "subscriptions/" + encodeURIComponent(providerId),
      );
      assert.equal(remote.notes.local_subscription_id, paid.id);
      assert.equal(remote.short_url, url);
      console.log(
        "Complete the Razorpay TEST payment in the opened browser within ten minutes.",
      );
      const checkout = await browser.newPage();
      await checkout.goto(url);
      await expect
        .poll(
          async () => {
            const receipt = await db.billingPayment.findFirst({
              where: {
                clinicId: clinic.id,
                subscriptionId: paid.id,
                status: "SUCCEEDED",
                amountMinor: 49900,
                currency: "INR",
              },
              select: {
                providerPaymentId: true,
                amountMinor: true,
                currency: true,
              },
            });
            if (!receipt) return false;
            const charge = await db.billingWebhookEvent.findFirst({
              where: {
                status: "PROCESSED",
                eventType: "subscription.charged",
                AND: [
                  {
                    payload: {
                      path: ["subscription", "id"],
                      equals: providerId,
                    },
                  },
                  {
                    payload: {
                      path: ["payment", "id"],
                      equals: receipt.providerPaymentId,
                    },
                  },
                ],
              },
              select: { payload: true },
            });
            return matchesCapturedCharge(charge?.payload, providerId, receipt);
          },
          { timeout: 600000, intervals: [5000] },
        )
        .toBe(true);
      const active = await db.clinicSubscription.findFirstOrThrow({
        where: {
          id: paid.id,
          clinicId: clinic.id,
          providerSubscriptionId: providerId,
          status: "ACTIVE",
        },
        select: { planVersion: { select: { code: true, entitlements: true } } },
      });
      const starter = DENTALFLOW_COMMERCIAL_PLANS.find(
        (plan) => plan.code === "STARTER_MONTHLY",
      )!;
      assert.equal(active.planVersion.code, starter.code);
      assert.deepEqual(active.planVersion.entitlements, starter.entitlements);
      await page.goto(home);
      await expect(page).toHaveURL(home);
      await page.goto(home + "/billing");
      await expect(
        page.getByRole("heading", { name: "Recent billing records" }),
      ).toBeVisible();
      await expect(page.getByText(/succeeded/i).first()).toBeVisible();
      await card("Professional")
        .getByRole("button", { name: "Schedule plan change" })
        .click();
      await expect(
        page.getByText(/Change request for Professional/),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Cancel subscription", exact: true })
        .click();
      await page.getByRole("button", { name: "Confirm cancellation" }).click();
      await expect
        .poll(async () => {
          const s = await db.clinicSubscription.findUniqueOrThrow({
            where: { id: paid.id },
          });
          return s.cancelAtPeriodEnd || s.status === "CANCELLED";
        })
        .toBe(true);
      console.log(
        "Passed staging trial, expiry, retention, checkout, webhook, payment history, scheduled upgrade and cancellation.",
      );
    } finally {
      await browser.close();
    }
  } finally {
    await db.$disconnect();
  }
}
void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.name : "Walkthrough failed");
  process.exitCode = 1;
});
