import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";

test("mobile workflow changes focus the new heading and reset table scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 520 });
  const styles = await postcss([
    tailwindcss({
      content: ["./src/features/marketing/components/product-demo.tsx"],
    }),
  ]).process("@tailwind base; @tailwind utilities;", { from: undefined });
  const bundle = await build({
    stdin: {
      contents: `
      import {createRoot} from "react-dom/client";
      import {ProductDemo} from "@/features/marketing/components/product-demo";
      createRoot(document.getElementById("demo")).render(<ProductDemo />);
    `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    jsx: "automatic",
    write: false,
  });
  await page.route("**/*", (route) => route.abort());
  await page.setContent(
    '<button autofocus>Before demo</button><main id="demo"></main>',
  );
  await page.addStyleTag({ content: styles.css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const workflow = page.getByRole("heading");
  await expect(workflow).toHaveText("Dashboard");
  await expect(page.getByRole("button", { name: "Before demo" })).toBeFocused();
  await page.getByRole("button", { name: "Appointments" }).press("Enter");
  await expect(workflow).toBeFocused();
  await expect(workflow).toHaveAccessibleDescription("Step 3 of 5");
  await page.keyboard.press("Tab");
  const region = page.getByRole("region");
  await expect(region).toBeFocused();
  await region.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  expect(await region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Next workflow" }).press("Enter");
  await expect(workflow).toHaveText("Treatment plans");
  await expect(workflow).toBeFocused();
  await expect(workflow).toBeInViewport({ ratio: 1 });
  await expect(region).toHaveJSProperty("scrollLeft", 0);
  await page.getByRole("button", { name: "Next workflow" }).press("Enter");
  await page.getByRole("button", { name: "Restart tour" }).press("Enter");
  await expect(workflow).toHaveText("Dashboard");
  await expect(workflow).toBeFocused();
  await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();
});
