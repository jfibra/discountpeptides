import type { Metadata, Viewport } from "next";
import type { SeoRow } from "@/lib/cms/build";
import { getSeoOverrides } from "@/lib/cms/site-data";

export const TAG_ALL = "mydailykit-seo";
export const SITE_NAME = "Discount Peptides";
export const DEFAULT_SITE_URL = "https://discountspeptides.com";
export const DEFAULT_THEME_COLOR = "#07140F";
export const DEFAULT_OG_IMAGE = "/social-preview.png";
export const DEFAULT_LOGO = "/icon-512.png";

export interface MyDailyKitSeo {
  title: string;
  description: string;
  canonical: string;
  robots: { index: boolean; follow: boolean };
  openGraph: {
    type: string;
    title: string | null;
    description: string | null;
    image: string | null;
    imageAlt: string | null;
    siteName: string;
    url: string;
  };
  twitter: {
    card: string;
    title: string | null;
    description: string | null;
    image: string | null;
    site: string | null;
    creator: string | null;
  };
  branding?: {
    favicon: string | null;
    appleTouchIcon: string | null;
    logo: string | null;
    themeColor: string | null;
  };
  verification?: {
    google: string | null;
    bing: string | null;
  };
  structuredData: unknown[];
}

export interface FallbackMeta {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
}

function getConfig() {
  const url = String(process.env.MYDAILYKIT_URL || "https://mydailykit.vercel.app").replace(/\/+$/, "");
  const siteId = process.env.MYDAILYKIT_SITE_ID || "";
  const apiKey = process.env.MYDAILYKIT_API_KEY || "";
  return { url, siteId, apiKey, configured: Boolean(siteId && apiKey) };
}

export function isMyDailyKitConfigured(): boolean {
  return getConfig().configured;
}

export function tagsForPath(path: string): string[] {
  return [TAG_ALL, `${TAG_ALL}:${path}`];
}

async function mdkFetch<T>(
  endpoint: string,
  tags: string[],
  asText = false
): Promise<T | null> {
  const { url, siteId, apiKey, configured } = getConfig();
  if (!configured) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(url + endpoint, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "X-Site-ID": siteId,
        Accept: asText ? "text/plain" : "application/json",
      },
      next: { revalidate: 300, tags },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (asText ? await res.text() : await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveSeo(
  path: string,
  opts?: { locale?: string; context?: Record<string, string> }
): Promise<MyDailyKitSeo | null> {
  const params = new URLSearchParams({ path, locale: opts?.locale || "en" });
  if (opts?.context && Object.keys(opts.context).length) {
    params.set("context", JSON.stringify(opts.context));
  }
  const [body, overrides] = await Promise.all([
    mdkFetch<{ seo?: MyDailyKitSeo }>(`/api/v1/seo/resolve?${params.toString()}`, tagsForPath(path)),
    getSeoOverrides(),
  ]);
  const base = body?.seo && typeof body.seo === "object" ? body.seo : null;
  const override = overrides.get(path);
  return override ? applySeoOverride(base, override) : base;
}

/**
 * Admin SEO (Supabase seo_pages) wins field by field over MyDailyKit; empty
 * fields fall through to MyDailyKit, then to each page's built-in defaults.
 */
function applySeoOverride(base: MyDailyKitSeo | null, o: SeoRow): MyDailyKitSeo {
  const pick = (v: string | null | undefined, fallback: string | null | undefined) =>
    typeof v === "string" && v.trim() ? v.trim() : fallback ?? null;
  const title = pick(o.title, base?.title) || "";
  const description = pick(o.description, base?.description) || "";
  return {
    title,
    description,
    canonical: pick(o.canonical, base?.canonical) || "",
    robots: o.noindex ? { index: false, follow: true } : base?.robots ?? { index: true, follow: true },
    openGraph: {
      type: base?.openGraph?.type || "website",
      title: pick(o.og_title, base?.openGraph?.title),
      description: pick(o.og_description, base?.openGraph?.description),
      image: pick(o.og_image, base?.openGraph?.image),
      imageAlt: base?.openGraph?.imageAlt ?? null,
      siteName: base?.openGraph?.siteName || SITE_NAME,
      url: base?.openGraph?.url || "",
    },
    twitter: {
      card: base?.twitter?.card || "summary_large_image",
      title: o.og_title ? o.og_title : base?.twitter?.title ?? null,
      description: o.og_description ? o.og_description : base?.twitter?.description ?? null,
      image: o.og_image ? o.og_image : base?.twitter?.image ?? null,
      site: base?.twitter?.site ?? null,
      creator: base?.twitter?.creator ?? null,
    },
    branding: base?.branding,
    verification: base?.verification,
    structuredData: base?.structuredData ?? [],
  };
}

export async function fetchMyDailyKitSitemap(): Promise<{
  baseUrl: string;
  urls: Array<{ path: string; lastmod?: string; changefreq?: string; priority?: number }>;
} | null> {
  const body = await mdkFetch<{
    baseUrl?: string;
    urls?: Array<{ path: string; lastmod?: string; changefreq?: string; priority?: number }>;
  }>("/api/v1/seo/sitemap?format=json", [TAG_ALL, `${TAG_ALL}:sitemap`]);
  if (!body?.baseUrl || !Array.isArray(body.urls)) return null;
  return { baseUrl: body.baseUrl, urls: body.urls };
}

export async function fetchMyDailyKitRobots(): Promise<string | null> {
  const text = await mdkFetch<string>(
    "/api/v1/seo/robots",
    [TAG_ALL, `${TAG_ALL}:robots`],
    true
  );
  return text && /user-agent\s*:/i.test(text) ? text : null;
}

function cleanStr(v: string | null | undefined): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function buildIcons(seo: MyDailyKitSeo | null): Metadata["icons"] {
  const fav = cleanStr(seo?.branding?.favicon);
  const apple = cleanStr(seo?.branding?.appleTouchIcon);
  return {
    icon: fav
      ? [{ url: fav }]
      : [
          { url: "/favicon.ico", sizes: "any" },
          { url: "/favicon.svg", type: "image/svg+xml" },
          { url: "/favicon-32.png", type: "image/png", sizes: "32x32" },
        ],
    shortcut: fav ? [fav] : ["/favicon.ico"],
    apple: apple ? [{ url: apple }] : [{ url: "/apple-touch-icon.png" }],
  };
}

export function buildMetadata(
  seo: MyDailyKitSeo | null,
  fallback: FallbackMeta
): Metadata {
  const title = cleanStr(seo?.title) || fallback.title;
  const description = cleanStr(seo?.description) || fallback.description;
  const canonical =
    cleanStr(seo?.canonical) ||
    `${DEFAULT_SITE_URL}${fallback.path === "/" ? "/" : fallback.path}`;

  const ogImage = cleanStr(seo?.openGraph?.image) || DEFAULT_OG_IMAGE;
  const ogTitle = cleanStr(seo?.openGraph?.title) || title;
  const ogDesc = cleanStr(seo?.openGraph?.description) || description;
  const ogAlt = cleanStr(seo?.openGraph?.imageAlt) || ogTitle;
  const ogSiteName = cleanStr(seo?.openGraph?.siteName) || SITE_NAME;
  const ogUrl = cleanStr(seo?.openGraph?.url) || canonical;

  const twImage = cleanStr(seo?.twitter?.image) || ogImage;
  const twTitle = cleanStr(seo?.twitter?.title) || ogTitle;
  const twDesc = cleanStr(seo?.twitter?.description) || ogDesc;
  const twCard =
    seo?.twitter?.card === "summary" ||
    seo?.twitter?.card === "summary_large_image"
      ? seo.twitter.card
      : "summary_large_image";

  const googleVer = cleanStr(seo?.verification?.google);
  const bingVer = cleanStr(seo?.verification?.bing);

  return {
    metadataBase: new URL(DEFAULT_SITE_URL),
    title,
    description,
    alternates: { canonical },
    robots: fallback.noIndex
      ? { index: false, follow: true }
      : {
          index: seo?.robots?.index ?? true,
          follow: seo?.robots?.follow ?? true,
          googleBot: { "max-image-preview": "large" },
        },
    icons: buildIcons(seo),
    openGraph: {
      type: "website",
      siteName: ogSiteName,
      url: ogUrl,
      title: ogTitle,
      description: ogDesc,
      images: [{ url: ogImage, alt: ogAlt }],
    },
    twitter: {
      card: twCard,
      title: twTitle,
      description: twDesc,
      images: [twImage],
      site: cleanStr(seo?.twitter?.site),
      creator: cleanStr(seo?.twitter?.creator),
    },
    verification:
      googleVer || bingVer
        ? {
            google: googleVer,
            other: bingVer ? { "msvalidate.01": bingVer } : undefined,
          }
        : undefined,
  };
}

export function buildViewport(seo: MyDailyKitSeo | null): Viewport {
  return {
    themeColor: cleanStr(seo?.branding?.themeColor) || DEFAULT_THEME_COLOR,
  };
}
