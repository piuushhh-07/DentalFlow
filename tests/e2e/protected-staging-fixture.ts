import { test as base } from "@playwright/test";

import { openProtectedStagingPreview } from "../../scripts/staging-billing-preview";
import { reviewedStagingOrigin } from "./reviewed-staging-login";

export { expect } from "@playwright/test";

export const test = base.extend<{ stagingProtection: void }>({
  stagingProtection: [
    async ({ context }, use) => {
      const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
      if (secret) {
        const origin = reviewedStagingOrigin(process.env);
        await openProtectedStagingPreview(context, origin, secret);
      }
      await use();
    },
    { auto: true },
  ],
});
