import { expect, test } from "@playwright/test";
import { build } from "esbuild";

import { registerSyntheticClinic } from "../../scripts/staging-billing-onboarding";

test("the billing runner submits the real registration wizard once after review", async ({
  page,
}) => {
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
