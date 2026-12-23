/**
 * Turns CMS rows (Supabase) into the exact globals the legacy pages already
 * use: DATA, VENDOR_CONFIG, CATEGORIES, PHD_DESCRIPTIONS, window.DP_AUDIT and
 * the vendor sales map.
 *
 * Pure and dependency-free on purpose: the Next app and the one-time import
 * script (run directly by Node) both use it, so the import can prove that what
 * it wrote rebuilds the page data the site shows today.
 */

// ---------------------------------------------------------------------------
// Row types (one per table)
// ---------------------------------------------------------------------------
export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  visible: boolean;
}

export interface CompoundRow {
  id: string;
  name: string;
  slug: string;
  category_id: string | null;
  formats: string[];
  description: string | null;
  phd_slug: string | null;
  verification_notes: string | null;
  is_excluded: boolean;
  visible: boolean;
  sort_order: number;
}

export interface SizeNoteRow {
  id: string;
  compound_id: string;
  format: string;
  size_label: string;
  notes: string;
}

export interface VendorRow {
  id: string;
  name: string;
  slug: string;
  visible: boolean;
  sort_order: number;
  site_url: string | null;
  logo_url: string | null;
  affiliate_status: string;
  tracking_type: string | null;
  affiliate_link_base: string | null;
  affiliate_link_style: string | null;
  affiliate_path_suffix: string | null;
  partner_label: string | null;
  promo_code: string | null;
  code_discount_pct: number | string | null;
  code_disclosure: string | null;
  allow_sales: boolean;
  currency: string;
  ships_to: string | null;
  ships_to_label: string | null;
  shipping_info: string | null;
  payment_methods: string[] | null;
  payment_note: string | null;
  shipping_payment_researched: string | null;
  extra_links: { label: string; url: string }[];
  origin: string;
  coa_status: string;
  coa_labs: string[];
  purity_min: number | string | null;
  purity_max: number | string | null;
  purity_basis: string | null;
  coa_count: number | null;
  coa_count_label: string | null;
  audit_notes: string | null;
  config_extra: Record<string, unknown>;
}

export interface OfferRow {
  id: string;
  compound_id: string;
  vendor_id: string;
  format: string;
  size_label: string;
  amount_mg: number | string | null;
  price: number | string;
  compare_at_price: number | string | null;
  currency: string;
  product_url: string | null;
  promo_code: string | null;
  no_code: boolean;
  is_live: boolean;
  last_checked_at: string | null;
  last_check_error: string | null;
  visible: boolean;
  sort_order: number;
}

export interface SalesBannerRow {
  id: string;
  vendor_id: string;
  gives: string;
  code: string | null;
  combines_with_our_code: boolean | null;
  exclusions: string | null;
  starts_at: string | null;
  ends_at: string | null;
  source: string | null;
  verified_on: string | null;
  visible: boolean;
  sort_order: number;
}

export interface SiteCopyRow {
  key: string;
  label: string;
  page: string;
  format: "html" | "text" | "json";
  content: string;
  enabled: boolean;
}

export interface SeoRow {
  path: string;
  title: string | null;
  description: string | null;
  og_title: string | null;
  og_description: string | null;
  og_image: string | null;
  canonical: string | null;
  noindex: boolean;
}

export interface RedirectRow {
  source_path: string;
  destination: string;
  status_code: number;
  enabled: boolean;
}

export interface CmsRows {
  categories: CategoryRow[];
  compounds: CompoundRow[];
  sizeNotes: SizeNoteRow[];
  vendors: VendorRow[];
  offers: OfferRow[];
  sales: SalesBannerRow[];
}

// ---------------------------------------------------------------------------
// Page-data shapes (what the templates read)
// ---------------------------------------------------------------------------
export interface CatalogItem {
  peptide: string;
  format: string;
  size: string;
  amount_mg: number | null;
  prices: Record<string, number>;
  lowest: number | null;
  notes: string | null;
  vendor_product_urls?: Record<string, string>;
  category?: string | null;
  onSale?: Record<string, number>;
  liveVerified?: Record<string, true>;
  noCode?: Record<string, true>;
  codes?: Record<string, string>;
}

export type VendorConfig = Record<string, unknown>;

export interface AuditEntry {
  origin: string;
  coa: string;
  labs?: string[];
  purity_min?: number;
  purity_max?: number;
  purity_basis?: string;
  coa_count?: number;
  coa_count_label?: string;
  notes?: string;
}

export interface VendorSale {
  code: string | null;
  combines_with_our_code: boolean | null;
  end: string | null;
  exclusions: string | null;
  gives: string;
  source: string | null;
  start: string | null;
  verified: string | null;
}

export interface PageData {
  DATA: { included: CatalogItem[]; excluded: CatalogItem[] };
  VENDOR_CONFIG: Record<string, VendorConfig>;
  CATEGORIES: Record<string, { desc: string; peptides: string[] }>;
  PHD_DESCRIPTIONS: Record<string, { d: string; u: string }>;
  AUDIT_VENDORS: Record<string, AuditEntry>;
  SALE_VENDORS: string[];
  VENDOR_SALES: Record<string, VendorSale[]>;
  lastChecked: string | null;
}

export const PHD_BASE_URL = "https://peptidehealthdigest.vercel.app/peptides/";

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
/** Same rule as compoundSlug() in templates/index.html and lib/catalog.ts. */
export function slugify(name: string): string {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function toNum(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function itemKey(compoundId: string, format: string, size: string): string {
  return `${compoundId}\u0000${format}\u0000${size}`;
}

/** Postgres date / timestamptz to the ISO strings the JSON used. */
function isoSeconds(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

// ---------------------------------------------------------------------------
// builder
// ---------------------------------------------------------------------------
export function buildPageData(rows: CmsRows): PageData {
  const categories = rows.categories.filter((c) => c.visible);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const compounds = rows.compounds.filter((c) => c.visible);
  const compoundById = new Map(compounds.map((c) => [c.id, c]));
  const vendors = rows.vendors.filter((v) => v.visible);
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const notesByKey = new Map(rows.sizeNotes.map((n) => [itemKey(n.compound_id, n.format, n.size_label), n.notes]));

  // ---- DATA ----
  const items = new Map<string, { compound: CompoundRow; item: CatalogItem }>();
  const offers = [...rows.offers].sort((a, b) => a.sort_order - b.sort_order);
  let lastChecked: string | null = null;
  for (const o of offers) {
    if (!o.visible) continue;
    const compound = compoundById.get(o.compound_id);
    const vendor = vendorById.get(o.vendor_id);
    if (!compound || !vendor) continue;
    const price = toNum(o.price);
    if (price === null || price <= 0) continue;
    const key = itemKey(compound.id, o.format, o.size_label);
    let entry = items.get(key);
    if (!entry) {
      const cat = compound.category_id ? categoryById.get(compound.category_id) : undefined;
      entry = {
        compound,
        item: {
          peptide: compound.name,
          format: o.format,
          size: o.size_label,
          amount_mg: null,
          prices: {},
          lowest: null,
          notes: notesByKey.get(key) ?? null,
          vendor_product_urls: {},
          category: cat ? cat.name : null,
        },
      };
      items.set(key, entry);
    }
    const it = entry.item;
    it.prices[vendor.name] = price;
    if (it.amount_mg === null) it.amount_mg = toNum(o.amount_mg);
    if (o.product_url) it.vendor_product_urls![vendor.name] = o.product_url;
    const was = toNum(o.compare_at_price);
    // Sale prices show only for vendors cleared for sales (the page would
    // otherwise put the "was" price back, see hideUnconfirmedSales()).
    if (was !== null && was > price && vendor.allow_sales) (it.onSale ||= {})[vendor.name] = was;
    if (o.is_live) (it.liveVerified ||= {})[vendor.name] = true;
    if (o.no_code) (it.noCode ||= {})[vendor.name] = true;
    if (o.promo_code) (it.codes ||= {})[vendor.name] = o.promo_code;
    if (o.last_checked_at && (!lastChecked || o.last_checked_at > lastChecked)) lastChecked = o.last_checked_at;
  }

  const usd = (vendorName: string) => {
    const v = vendors.find((x) => x.name === vendorName);
    return !v || (v.currency || "USD").toUpperCase() === "USD";
  };
  const included: CatalogItem[] = [];
  const excluded: CatalogItem[] = [];
  const ordered = [...items.values()].sort(
    (a, b) =>
      a.compound.sort_order - b.compound.sort_order ||
      a.compound.name.localeCompare(b.compound.name) ||
      a.item.format.localeCompare(b.item.format) ||
      (a.item.amount_mg ?? 0) - (b.item.amount_mg ?? 0) ||
      a.item.size.localeCompare(b.item.size)
  );
  for (const { compound, item } of ordered) {
    const usdPrices = Object.entries(item.prices).filter(([v]) => usd(v)).map(([, p]) => p);
    item.lowest = usdPrices.length ? Math.min(...usdPrices) : null;
    if (item.vendor_product_urls && !Object.keys(item.vendor_product_urls).length) delete item.vendor_product_urls;
    (compound.is_excluded ? excluded : included).push(item);
  }

  // ---- VENDOR_CONFIG ----
  const VENDOR_CONFIG: Record<string, VendorConfig> = {};
  for (const v of [...vendors].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))) {
    const cfg: VendorConfig = {
      ...(v.config_extra || {}),
      status: v.affiliate_status,
      site_url: v.site_url,
      tracking_type: v.tracking_type,
      affiliate_link_base: v.affiliate_link_base,
      promo_code: v.promo_code,
    };
    const opt: [string, unknown][] = [
      ["payment_methods", v.payment_methods],
      ["shipping_info", v.shipping_info],
      ["shipping_payment_researched", v.shipping_payment_researched],
      ["payment_note", v.payment_note],
      ["affiliate_path_suffix", v.affiliate_path_suffix],
      ["code_discount_pct", toNum(v.code_discount_pct)],
      ["code_disclosure", v.code_disclosure],
      ["extra_links", v.extra_links && v.extra_links.length ? v.extra_links : null],
      ["partner_label", v.partner_label],
      ["currency", v.currency && v.currency.toUpperCase() !== "USD" ? v.currency.toUpperCase() : null],
      ["ships_to", v.ships_to],
      ["ships_to_label", v.ships_to_label],
      ["affiliate_link_style", v.affiliate_link_style],
      ["logo_url", v.logo_url],
    ];
    for (const [k, val] of opt) if (val !== null && val !== undefined && val !== "") cfg[k] = val;
    VENDOR_CONFIG[v.name] = cfg;
  }

  // ---- CATEGORIES ----
  const CATEGORIES: PageData["CATEGORIES"] = {};
  for (const c of [...categories].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))) {
    const peptides = compounds
      .filter((p) => p.category_id === c.id && !p.is_excluded)
      .map((p) => p.name)
      .sort();
    CATEGORIES[c.name] = { desc: c.description || "", peptides };
  }

  // ---- PHD_DESCRIPTIONS ----
  const PHD_DESCRIPTIONS: PageData["PHD_DESCRIPTIONS"] = {};
  for (const c of compounds) {
    if (c.description && c.phd_slug) PHD_DESCRIPTIONS[c.name] = { d: c.description, u: PHD_BASE_URL + c.phd_slug };
  }

  // ---- window.DP_AUDIT.vendors ----
  const AUDIT_VENDORS: Record<string, AuditEntry> = {};
  for (const v of vendors) {
    const e: AuditEntry = { origin: v.origin, coa: v.coa_status };
    if (v.coa_labs && v.coa_labs.length) e.labs = v.coa_labs;
    const pmin = toNum(v.purity_min);
    const pmax = toNum(v.purity_max);
    if (pmin !== null) e.purity_min = pmin;
    if (pmax !== null) e.purity_max = pmax;
    if (v.purity_basis) e.purity_basis = v.purity_basis;
    if (v.coa_count !== null && v.coa_count !== undefined) e.coa_count = v.coa_count;
    if (v.coa_count_label) e.coa_count_label = v.coa_count_label;
    if (v.audit_notes) e.notes = v.audit_notes;
    AUDIT_VENDORS[v.name] = e;
  }

  // ---- sales ----
  const SALE_VENDORS = vendors.filter((v) => v.allow_sales).map((v) => v.name).sort();
  const VENDOR_SALES: Record<string, VendorSale[]> = {};
  for (const s of [...rows.sales].sort((a, b) => a.sort_order - b.sort_order)) {
    if (!s.visible) continue;
    const v = vendorById.get(s.vendor_id);
    if (!v) continue;
    (VENDOR_SALES[v.name] ||= []).push({
      code: s.code,
      combines_with_our_code: s.combines_with_our_code,
      end: isoSeconds(s.ends_at),
      exclusions: s.exclusions,
      gives: s.gives,
      source: s.source,
      start: isoSeconds(s.starts_at),
      verified: s.verified_on,
    });
  }

  return {
    DATA: { included, excluded },
    VENDOR_CONFIG,
    CATEGORIES,
    PHD_DESCRIPTIONS,
    AUDIT_VENDORS,
    SALE_VENDORS,
    VENDOR_SALES,
    lastChecked: isoSeconds(lastChecked),
  };
}
