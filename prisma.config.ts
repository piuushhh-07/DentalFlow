import "dotenv/config";

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Prisma 7 loads this config during client generation in Vercel builds.
    // Preview builds may not have a database URL; generation does not connect.
    // Use a loopback-only fallback so missing credentials never target a real DB.
    // The production migration workflow separately requires and validates DIRECT_URL.
    url:
      process.env.DIRECT_URL ??
      process.env.DATABASE_URL ??
      "postgresql://build:build@127.0.0.1:5432/build?schema=public",
  },
});
