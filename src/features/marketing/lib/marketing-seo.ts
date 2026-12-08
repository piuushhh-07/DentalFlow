import type { Metadata, MetadataRoute } from "next";

export const marketingPaths = [
  "/product",
  "/product/features",
  "/product/pricing",
  "/product/demo",
  "/product/faq",
  "/product/contact",
] as const;

type MarketingPath = (typeof marketingPaths)[number];
type Environment = Record<string, string | undefined>;

export function approvedMarketingOrigin(env: Environment): string | null {
  if (
    env.DENTALFLOW_MARKETING_INDEXING_ENABLED !== "true" ||
    env.VERCEL_ENV !== "production"
  ) {
    return null;
  }
  try {
    const url = new URL(env.NEXT_PUBLIC_SITE_URL ?? "");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      url.port ||
      !url.hostname.includes(".") ||
      url.hostname.endsWith(".localhost")
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function marketingMetadata(
  path: MarketingPath,
  title: string,
  description: string,
  env: Environment,
): Metadata {
  const origin = approvedMarketingOrigin(env);
  if (!origin) {
    return { title, description, robots: { index: false, follow: false } };
  }
  const url = origin + path;
  const image = origin + "/app-icons/dentalflow-512.png";
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: "DentalFlow",
      locale: "en_IN",
      title: title + " | DentalFlow",
      description,
      url,
      images: [{ url: image, width: 512, height: 512, alt: "DentalFlow" }],
    },
    twitter: {
      card: "summary",
      title: title + " | DentalFlow",
      description,
      images: [image],
    },
  };
}

export function marketingSitemap(env: Environment): MetadataRoute.Sitemap {
  const origin = approvedMarketingOrigin(env);
  if (!origin) return [];
  return marketingPaths.map((path) => ({ url: origin + path }));
}

export function marketingRobots(env: Environment): MetadataRoute.Robots {
  const origin = approvedMarketingOrigin(env);
  if (!origin) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      allow: [
        ...marketingPaths.map((path) => path + "$"),
        "/app-icons/dentalflow-512.png$",
        "/_next/static/",
        "/icon.svg$",
      ],
      disallow: "/",
    },
    sitemap: origin + "/sitemap.xml",
  };
}
