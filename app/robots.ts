import type { MetadataRoute } from "next";
import { DEFAULT_SITE_URL, fetchMyDailyKitRobots } from "@/lib/mydailykit";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const remote = await fetchMyDailyKitRobots();
  if (remote) {
    const sitemapMatch = remote.match(/^Sitemap:\s*(\S+)/im);
    return {
      rules: {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin-reviews", "/api/"],
      },
      sitemap: sitemapMatch ? sitemapMatch[1] : `${DEFAULT_SITE_URL}/sitemap.xml`,
    };
  }
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin-reviews", "/api/"],
    },
    sitemap: `${DEFAULT_SITE_URL}/sitemap.xml`,
  };
}
