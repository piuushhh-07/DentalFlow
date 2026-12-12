import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";

// Exercise the owner portal without credentials, a database or payment requests.
async function render(page: Page, pending: boolean) {
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { BillingPortal } from "@/features/billing/components/billing-portal";
        import { DENTALFLOW_COMMERCIAL_PLANS } from "@/features/billing/lib/billing-commercial-plans";
        const now=Date.now();
        const plan={...DENTALFLOW_COMMERCIAL_PLANS[0],currency:"INR",version:1,id:"20000000-0000-4000-8000-000000000001"};
        const subscription=${pending} ? {
          status:"CHECKOUT_PENDING", providerLinked:true,checkoutUnsent:false,
          checkoutExpiresAt:new Date(now+900000),trialEndsAt:new Date(now+900000+604800000),
          checkoutUrl:"https://rzp.io/i/synthetic",planVersion:plan,payments:[],
          cancelAtPeriodEnd:false,graceUntil:null
        } : null;
        createRoot(document.getElementById("root")).render(
          <BillingPortal serverNow={now} clinicId="synthetic" plans={[plan]} canManageBilling
            checkoutAvailable autoPayEnabled offerTrial={!subscription} subscription={subscription}
            paymentSummary={null} usage={{patients:0,dentists:0,staff:0}} />
        );
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    plugins: [
      {
        name: "offline",
        setup(builder) {
          builder.onResolve(
            { filter: /^(next\/navigation|@\/features\/billing\/actions)$/ },
            (args) => ({ path: args.path, namespace: "offline" }),
          );
          builder.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
            contents: `
        export function useRouter(){return {refresh(){}}}
        function unexpected(){throw new Error("Unexpected action")}
        export {unexpected as startBillingTrialAction, unexpected as refreshTrialAuthorizationAction,
          unexpected as cancelBillingSubscriptionAction, unexpected as startBillingCheckoutAction,
          unexpected as scheduleBillingPlanChangeAction};
      `,
          }));
        },
      },
    ],
    bundle: true,
    jsx: "automatic",
    write: false,
  });
  await page.route("**/*", (route) => route.abort());
  await page.clock.install({ time: new Date("2026-12-12T01:00:00Z") });
  await page.setContent('<main id="root"></main>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
}

test("expired terms require a fresh review and fresh consent", async ({
  page,
}) => {
  await render(page, false);
  await page.getByRole("button", { name: "Review 7-day free trial" }).click();
  const authorize = page.getByRole("button", { name: "Authorize AutoPay" });
  await page.getByRole("checkbox").check();
  await expect(authorize).toBeEnabled();
  await expect(page.getByRole("timer")).toBeVisible();
  await page.clock.fastForward(16 * 60 * 1000);
  await expect(page.getByRole("alert")).toContainText("terms expired");
  await expect(authorize).toBeDisabled();
  await page.getByRole("button", { name: "Review fresh trial terms" }).click();
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await expect(authorize).toBeDisabled();
  await expect(page.getByRole("timer")).toBeVisible();
});

test("open mobile reservation loses its checkout link at expiry and keeps recovery controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await render(page, true);
  const link = page.getByRole("link", { name: "Continue provider checkout" });
  await expect(link).toBeVisible();
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByText("Trial ends", { exact: true })).toHaveCount(0);
  await page.clock.fastForward(16 * 60 * 1000);
  await expect(
    page.getByRole("heading", { name: "Checkout expired" }),
  ).toBeVisible();
  await expect(link).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /Continue to checkout|Review 7-day|Resume reserved/,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Refresh authorization status" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Cancel subscription" }),
  ).toBeEnabled();
});
