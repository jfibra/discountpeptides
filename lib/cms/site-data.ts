import "server-only";
import fs from "node:fs";
import path from "node:path";
import { cache } from "react";
import { supabasePublicConfigured } from "@/lib/supabase/env";
import {
  buildPageData,
  type CategoryRow,
  type CompoundRow,
  type OfferRow,
  type PageData,
  type RedirectRow,
  type SalesBannerRow,
  type SeoRow,
  type SiteCopyRow,
  type SizeNoteRow,
  type VendorRow,
} from "./build";
import { DEFAULT_DISCLAIMERS, DEFAULT_REDIRECTS, type Disclaimer } from "./defaults";
import { fetchPublicRows } from "./public";
import { CMS_TAGS } from "./tags";

/**
 * Site content from Supabase, or null when the site should keep using the
 * JSON/HTML built into the repo (Supabase not configured, unreachable, or
 * empty). Deduplicated per request; the fetches themselves are cached.
 */
export const getCmsCatalog = cache(async (): Promise<PageData | null> => {
  if (!supabasePublicConfigured()) return null;
  try {
    const t = CMS_TAGS.catalog;
    const [categories, compounds, sizeNotes, vendors, offers, sales] = await Promise.all([
      fetchPublicRows<CategoryRow>("categories", "id,name,slug,description,sort_order,visible", "sort_order.asc,id.asc", t),
      fetchPublicRows<CompoundRow>(
        "compounds",
        "id,name,slug,category_id,formats,description,phd_slug,verification_notes,is_excluded,visible,sort_order",
        "sort_order.asc,id.asc",
        t
      ),
      fetchPublicRows<SizeNoteRow>("size_notes", "id,compound_id,format,size_label,notes", "id.asc", t),
      fetchPublicRows<VendorRow>("vendors", "*", "sort_order.asc,id.asc", t),
      fetchPublicRows<OfferRow>(
        "offers",
        "id,compound_id,vendor_id,format,size_label,amount_mg,price,compare_at_price,currency,product_url,promo_code,no_code,is_live,last_checked_at,visible,sort_order",
        "sort_order.asc,id.asc",
        t
      ),
      fetchPublicRows<SalesBannerRow>("sales_banners", "*", "sort_order.asc,id.asc", t),
    ]);
    if (!compounds.length || !vendors.length || !offers.length) {
      console.warn("[cms] Supabase content tables are empty; using the built-in JSON.");
      return null;
    }
    return buildPageData({ categories, compounds, sizeNotes, vendors, offers, sales });
  } catch (err) {
    console.error("[cms] Could not load content from Supabase; using the built-in JSON.", err);
    return null;
  }
});

/** Enabled copy blocks by key ({} on fallback: templates keep their built-in text). */
export const getCopyBlocks = cache(async (): Promise<Record<string, SiteCopyRow>> => {
  if (!supabasePublicConfigured()) return {};
  try {
    const rows = await fetchPublicRows<SiteCopyRow>("site_copy", "key,label,page,format,content,enabled", "key.asc", CMS_TAGS.copy);
    return Object.fromEntries(rows.filter((r) => r.enabled).map((r) => [r.key, r]));
  } catch (err) {
    console.error("[cms] Could not load site copy; using the built-in text.", err);
    return {};
  }
});

export async function getDisclaimers(): Promise<Disclaimer[]> {
  const row = (await getCopyBlocks()).disclaimers;
  if (!row) return DEFAULT_DISCLAIMERS;
  try {
    const list = JSON.parse(row.content) as Disclaimer[];
    const ok = Array.isArray(list) && list.length > 0 && list.every((d) => d && typeof d.title === "string" && typeof d.body === "string");
    return ok ? list : DEFAULT_DISCLAIMERS;
  } catch {
    return DEFAULT_DISCLAIMERS;
  }
}

export const getSeoOverrides = cache(async (): Promise<Map<string, SeoRow>> => {
  if (!supabasePublicConfigured()) return new Map();
  try {
    const rows = await fetchPublicRows<SeoRow>(
      "seo_pages",
      "path,title,description,og_title,og_description,og_image,canonical,noindex",
      "path.asc",
      CMS_TAGS.seo
    );
    return new Map(rows.map((r) => [r.path, r]));
  } catch (err) {
    console.error("[cms] Could not load SEO overrides.", err);
    return new Map();
  }
});

export async function getRedirectRows(): Promise<RedirectRow[]> {
  if (!supabasePublicConfigured()) return DEFAULT_REDIRECTS.map((r) => ({ ...r, enabled: true }));
  try {
    return await fetchPublicRows<RedirectRow>("redirects", "source_path,destination,status_code,enabled", "source_path.asc", CMS_TAGS.redirects);
  } catch {
    return DEFAULT_REDIRECTS.map((r) => ({ ...r, enabled: true }));
  }
}

// ---------------------------------------------------------------------------
// Vendor sales for /api/member-sales
// ---------------------------------------------------------------------------
export async function getVendorSales(): Promise<Record<string, unknown>> {
  const cms = await getCmsCatalog();
  if (cms) return cms.VENDOR_SALES;
  const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "vendor_sales.json"), "utf8")) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("_")));
}
