import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwindcss from "tailwindcss";

async function mountClinicAccessControls(page: Page) {
  const styles = await postcss([
    tailwindcss({
      content: [
        "./src/features/platform-admin/components/clinic-access-control.tsx",
      ],
    }),
  ]).process("@tailwind base; @tailwind utilities;", { from: undefined });
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { ClinicAccessControl } from "@/features/platform-admin/components/clinic-access-control";
        createRoot(document.getElementById("root")).render(
          <>
            <ClinicAccessControl clinicId="clinic-active" suspended={false} version={0} />
            <ClinicAccessControl clinicId="clinic-suspended" suspended version={1} />
          </>
        );
      `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    jsx: "automatic",
    write: false,
    plugins: [
      {
        name: "stub-platform-admin-access-action",
        setup(builder) {
          builder.onResolve({ filter: /clinic-access-actions$/ }, () => ({
            path: resolve("tests/browser/platform-admin-access-action.ts"),
          }));
        },
      },
    ],
  });
  await page.route("**/*", (route) => route.abort());
  await page.setContent('<main id="root"></main>');
  await page.addStyleTag({ content: styles.css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
}

test("clinic access requires a deliberate reason and confirmation on all screen widths", async ({
  page,
}) => {
  await mountClinicAccessControls(page);
  const forms = page.locator("form");
  await expect(forms).toHaveCount(2);

  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const form of await forms.all()) {
      await expect(form.getByRole("button")).toBeInViewport({ ratio: 1 });
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }

  const suspendForm = forms.nth(0);
  const suspendReason = suspendForm.getByLabel("Reason to suspend this clinic");
  await expect(suspendReason).toHaveValue("");
  expect(await suspendReason.locator("option").allTextContents()).toEqual([
    "Select a reason",
    "Security concern",
    "Policy review",
    "Owner request",
  ]);
  expect(
    await suspendForm.evaluate(
      (form) => form instanceof HTMLFormElement && form.checkValidity(),
    ),
  ).toBe(false);
  await suspendForm.getByRole("button", { name: "Suspend clinic" }).click();
  await expect(page.locator("output")).toHaveCount(0);

  await suspendReason.selectOption("SECURITY");
  expect(
    await suspendForm.evaluate(
      (form) => form instanceof HTMLFormElement && form.checkValidity(),
    ),
  ).toBe(false);
  await suspendForm.getByRole("checkbox").check();
  await suspendForm.getByRole("button", { name: "Suspend clinic" }).click();
  await expect(suspendForm.getByRole("status")).toHaveText(
    "Synthetic action completed.",
  );
  await expect(page.locator("output")).toContainText(
    '"reason":"SECURITY","confirmed":"true"',
  );

  const reactivateForm = forms.nth(1);
  const reactivateReason = reactivateForm.getByLabel(
    "Reason to reactivate this clinic",
  );
  await expect(reactivateReason).toHaveValue("");
  expect(await reactivateReason.locator("option").allTextContents()).toEqual([
    "Select a reason",
    "Issue resolved",
    "Owner request",
  ]);
});
