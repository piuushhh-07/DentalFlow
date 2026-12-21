import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";

test("mobile navigation exposes every clinic module without horizontal scrolling", async ({
  page,
}) => {
  const styles = await postcss([
    tailwindcss({ content: ["./src/components/layout/app-navigation.tsx"] }),
  ]).process("@tailwind base; @tailwind utilities;", { from: undefined });
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { AppNavigation } from "@/components/layout/app-navigation";
        createRoot(document.getElementById("mobile")).render(<AppNavigation clinicId="clinic-one" activeSection="insurance" compact />);
        createRoot(document.getElementById("desktop")).render(<AppNavigation clinicId="clinic-one" activeSection="insurance" />);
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
  await page.setContent(
    '<div id="mobile" style="position:fixed;bottom:8px;left:8px;right:8px"></div><div id="desktop" hidden></div>',
  );
  await page.addStyleTag({ content: styles.css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  const more = nav.locator("summary");
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    await expect(nav.getByRole("link")).toHaveCount(3);
    for (const control of [more, ...(await nav.getByRole("link").all())]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const bounds = await control.boundingBox();
      expect(bounds?.width).toBeGreaterThanOrEqual(44);
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
    }
    await expect(more).toHaveAccessibleName("More (current module: Insurance)");
    await more.press("Enter");
    await expect(nav.getByRole("link")).toHaveCount(21);
    const panel = nav.getByRole("heading", { name: "More clinic modules" });
    await expect(panel).toBeInViewport({ ratio: 1 });
    const links = await nav
      .getByRole("link")
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("href")),
      );
    const desktopLinks = await page
      .locator("#desktop a")
      .evaluateAll((elements) =>
        elements.map((element) => element.getAttribute("href")),
      );
    expect(links).toEqual(desktopLinks);
    expect(links.every((href) => href?.startsWith("/clinic/clinic-one"))).toBe(
      true,
    );
    await expect(nav.getByRole("link", { name: "Insurance" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.keyboard.press("Tab");
    await expect(nav.getByRole("link", { name: "Leads" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await expect(nav.getByRole("link")).toHaveCount(3);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});
