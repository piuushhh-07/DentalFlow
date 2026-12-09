import type { MetadataRoute } from "next";

import { marketingRobots } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return marketingRobots(process.env);
}
