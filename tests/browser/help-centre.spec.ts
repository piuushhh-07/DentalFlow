import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";

test("clinic help filters answers locally and keeps support options accessible", async ({
  page,
}) => {
  const styles = await postcss([
    tailwindcss({
      content: ["./src/features/support/components/help-centre-search.tsx"],
    }),
  ]).process("@tailwind base; @tailwind utilities;", { from: undefined });
  const bundle = await build({
    stdin: {
      contents: `
    import { createRoot } from "react-dom/client";
    import { HelpCentreSearch } from "@/features/support/components/help-centre-search";
    createRoot(document.getElementById("help")).render(<HelpCentreSearch clinicId="clinic-one" />);
  `,
      loader: "tsx",
      resolveDir: process.cwd(),
    },
    bundle: true,
    jsx: "automatic",
    write: false,
    define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
  });
  await page.route("**/*", (route) => route.abort());
  await page.setViewportSize({ width: 320, height: 720 });
  await page.setContent('<div id="help"></div>');
  await page.addStyleTag({ content: styles.css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const search = page.getByRole("searchbox", {
    name: "Search help and common questions",
  });
  await expect(page.getByRole("status")).toHaveText("8 answers available");
  await search.fill("  AUTO pay ");
  await expect(
    page.getByRole("heading", { name: "Subscription and payments" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("1 answer available");
  await search.fill("training resources");
  await expect(
    page.getByRole("heading", { name: "Getting started" }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("1 answer available");
  await search.fill("missing-non-sensitive-example");
  await expect(page.getByRole("status")).toContainText("No answers match");
  await expect(
    page.getByRole("link", { name: "Subscription and billing" }),
  ).toHaveAttribute("href", "/clinic/clinic-one/billing");
  await expect(
    page.getByRole("link", { name: "Explore the fictional clinic" }),
  ).toHaveAttribute("href", "/product/demo");
  await expect(page.getByRole("link", { name: "Product FAQ" })).toHaveAttribute(
    "href",
    "/product/faq",
  );
  await page.getByRole("button", { name: "Clear" }).press("Enter");
  await expect(search).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("8 answers available");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});
