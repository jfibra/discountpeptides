import fs from "node:fs";
import path from "node:path";

export interface CatalogRow {
  peptide: string;
  format: string;
  size: string;
  amount_mg?: number | null;
  prices: Record<string, number>;
  lowest?: number;
  notes?: string | null;
  vendor_product_urls?: Record<string, string>;
  category?: string;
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

export function getCatalog(): CatalogData {
  if (cachedCatalog) return cachedCatalog;
  const file = path.join(process.cwd(), "data", "catalog.json");
  cachedCatalog = JSON.parse(fs.readFileSync(file, "utf8")) as CatalogData;
  return cachedCatalog;
}

export function getAllCompoundSlugs(): string[] {
  const { included } = getCatalog();
  const seen = new Set<string>();
  for (const row of included || []) {
    if (row?.peptide && row.prices && Object.keys(row.prices).length > 0) {
      seen.add(compoundSlug(row.peptide));
    }
  }
  return [...seen].sort();
}

export function getCompoundContext(slug: string): Record<string, string> | null {
  const normalized = slug.toLowerCase();
  const rows = (getCatalog().included || []).filter(
    (r) => r && compoundSlug(r.peptide) === normalized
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
