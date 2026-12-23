import "server-only";
import fs from "node:fs";
import path from "node:path";
import { getCmsCatalog } from "@/lib/cms/site-data";

export interface CatalogRow {
  peptide: string;
  format: string;
  size: string;
  amount_mg?: number | null;
  prices: Record<string, number>;
  lowest?: number | null;
  notes?: string | null;
  vendor_product_urls?: Record<string, string>;
  category?: string | null;
}

export interface CatalogData {
  included: CatalogRow[];
  excluded?: unknown[];
}

export function compoundSlug(name: string): string {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

let cachedCatalog: CatalogData | null = null;

/** Built-in catalog (data/catalog.json): the fallback while Supabase is off. */
function getJsonCatalog(): CatalogData {
  if (cachedCatalog) return cachedCatalog;
  const file = path.join(process.cwd(), "data", "catalog.json");
  cachedCatalog = JSON.parse(fs.readFileSync(file, "utf8")) as CatalogData;
  return cachedCatalog;
}

/** Listings visitors see: Supabase when it's configured, otherwise the JSON. */
export async function getCatalogRows(): Promise<CatalogRow[]> {
  const cms = await getCmsCatalog();
  return cms ? cms.DATA.included : getJsonCatalog().included || [];
}

export async function getAllCompoundSlugs(): Promise<string[]> {
  const seen = new Set<string>();
  for (const row of await getCatalogRows()) {
    if (row?.peptide && row.prices && Object.keys(row.prices).length > 0) {
      seen.add(compoundSlug(row.peptide));
    }
  }
  return [...seen].sort();
}

export async function getCompoundContext(slug: string): Promise<Record<string, string> | null> {
  const normalized = slug.toLowerCase();
  const rows = (await getCatalogRows()).filter(
    (r) => r && compoundSlug(r.peptide) === normalized && Object.keys(r.prices || {}).length > 0
  );
  if (!rows.length) return null;
  const vendors = new Set(rows.flatMap((r) => Object.keys(r.prices || {})));
  const n = vendors.size;
  return {
    name: rows[0].peptide,
    slug: normalized,
    category: rows.find((r) => r.category)?.category || "Research peptides",
    vendor_count: String(n),
    vendor_prices: `${n} vendor price${n === 1 ? "" : "s"}`,
  };
}
