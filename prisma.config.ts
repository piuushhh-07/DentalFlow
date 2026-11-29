import "dotenv/config";

import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Prisma CLI migrations use the direct Supabase database endpoint.
    // Application queries use DATABASE_URL through the transaction pooler.
    url: env("DIRECT_URL"),
  },
});
