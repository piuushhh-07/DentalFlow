import { test as base } from "@playwright/test";

import { reviewedStagingOrigin } from "./reviewed-staging-login";

export { expect } from "@playwright/test";

export const test = base.extend<{ stagingProtection: void }>({
  stagingProtection: [
    async ({ context }, use) => {
      const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      if (secret) {
        const origin = reviewedStagingOrigin(process.env);
        if (
          !/^dental-flow-[a-z0-9]+-piuushhh-07s-projects\.vercel\.app$/.test(
            origin.hostname,
          )
        ) {
          throw new Error("Protection access requires a reviewed Preview.");
        }
        const guardUrl = new URL("/staging/billing-walkthrough", origin).href;
        try {
          // Use the context cookie jar, not global browser headers. Do not
          // follow redirects or send the credential to third-party origins.
          const response = await context.request.get(guardUrl, {
            headers: {
              "x-vercel-protection-bypass": secret,
              "x-vercel-set-bypass-cookie": "true",
            },
            maxRedirects: 0,
            timeout: 20_000,
          });
          const status = response.status();
          await response.dispose();
          if (status !== 200 && (status < 300 || status >= 400)) {
            throw new Error("Protection access rejected.");
          }
          const probe = await context.request.get(guardUrl, {
            maxRedirects: 0,
            timeout: 20_000,
          });
          const ready = probe.status() === 200;
          await probe.dispose();
          if (!ready) throw new Error("Protection cookie not accepted.");
        } catch {
          // Never surface a request error containing a credential or cookie.
          throw new Error(
            "Could not establish protected staging browser access. Verify the Vercel automation secret and reviewed Preview.",
          );
        }
      }
      await use();
    },
    { auto: true },
  ],
});
