import type { MetadataRoute } from "next";

import { marketingSitemap } from "@/features/marketing/lib/marketing-seo";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return marketingSitemap(process.env);
}
