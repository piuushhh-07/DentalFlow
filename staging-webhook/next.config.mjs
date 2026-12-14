import base from "../next.config.mjs";

// Keep the generated client mapping from tsconfig when webpack bundles the
// webhook handler. There is no default node_modules/.prisma client.
const receiverConfig = {
  ...base,
  transpilePackages: ["@prisma/client"],
};

export default receiverConfig;
