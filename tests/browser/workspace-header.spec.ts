import { expect, test } from "@playwright/test";
import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "tailwindcss";

test("clinic header keeps notification and sign-out controls usable across widths", async ({
  page,
}) => {
  const styles = await postcss([
    tailwindcss({ content: ["./src/components/layout/workspace-header.tsx"] }),
  ]).process("@tailwind base; @tailwind utilities;", { from: undefined });
  const bundle = await build({
    stdin: {
      contents: `
        import { createRoot } from "react-dom/client";
        import { WorkspaceHeader } from "@/components/layout/workspace-header";
        createRoot(document.getElementById("root")).render(<WorkspaceHeader clinicId="test" notifications signOut={async () => {}} />);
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
  await page.setContent('<div id="root"></div>');
  await page.addStyleTag({ content: styles.css });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const width of [320, 375, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const notifications = page.getByRole("link", { name: "Notifications" });
    await expect(notifications).toHaveAttribute(
      "href",
      "/clinic/test/notifications",
    );
    const signOut = page.getByRole("button", { name: "Sign out" });
    for (const control of [notifications, signOut]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      const bounds = await control.boundingBox();
      expect(bounds?.width).toBeGreaterThanOrEqual(44);
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
});
