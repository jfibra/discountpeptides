import type { MetadataRoute } from "next";
import { getAllCompoundSlugs } from "@/lib/catalog";
import { DEFAULT_SITE_URL, fetchMyDailyKitSitemap } from "@/lib/mydailykit";
import { getAllPhdCategories } from "@/lib/phd-knowledge";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const remote = await fetchMyDailyKitSitemap();
  if (remote) {
    const base = remote.baseUrl.replace(/\/+$/, "");
    const seen = new Map<string, MetadataRoute.Sitemap[number]>();
    for (const u of remote.urls) {
      const p = u.path.startsWith("/") ? u.path : `/${u.path}`;
      seen.set(p, {
        url: `${base}${p}`,
        lastModified: u.lastmod ? new Date(u.lastmod) : undefined,
        changeFrequency: u.changefreq as MetadataRoute.Sitemap[number]["changeFrequency"],
        priority: u.priority,
      });
    }
    return [...seen.values()];
  }

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${DEFAULT_SITE_URL}/`, changeFrequency: "daily", priority: 1 },
    { url: `${DEFAULT_SITE_URL}/categories`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${DEFAULT_SITE_URL}/suppliers`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${DEFAULT_SITE_URL}/origin-coa-guide`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${DEFAULT_SITE_URL}/about`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${DEFAULT_SITE_URL}/privacy`, changeFrequency: "monthly", priority: 0.4 },
  ];

  const phdCategories = await getAllPhdCategories();
  const categoryRoutes: MetadataRoute.Sitemap = (
    phdCategories?.categories ?? []
  ).map((cat) => ({
    url: `${DEFAULT_SITE_URL}/categories/${cat.slug}`,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  const compounds: MetadataRoute.Sitemap = (await getAllCompoundSlugs()).map((slug) => ({
    url: `${DEFAULT_SITE_URL}/peptides/${slug}`,
    changeFrequency: "daily",
    priority: 0.6,
  }));

  return [...staticRoutes, ...categoryRoutes, ...compounds];
}
