/**
 * One-time import of the site's JSON/HTML content into Supabase.
 *
 *   node scripts/cms-import.ts            # import into empty tables
 *   node scripts/cms-import.ts --replace  # wipe the content tables first
 *   node scripts/cms-import.ts --verify   # only compare Supabase with the JSON
 *
 * Needs DATABASE_URL (in .env.local). Run from a machine with IPv6, or use the
 * Supabase pooler URL. Content tables only: admins and the audit log are kept.
 *
 * What it imports is what visitors see today: the DATA embedded in
 * templates/index.html, with the snapshot in data/live_prices.json and the
 * "confirmed sales only" rule applied exactly as the page applies them at load.
 * Offers the snapshot removed, and the hidden vendor's offers from
 * data/catalog.json, are kept as hidden rows.
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { buildPageData, slugify, type CmsRows, type CatalogItem } from "../lib/cms/build.ts";
import { COPY_BLOCKS, DEFAULT_DISCLAIMERS, DEFAULT_REDIRECTS } from "../lib/cms/defaults.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = new Set(process.argv.slice(2));

// ---------------------------------------------------------------------------
// env
// ---------------------------------------------------------------------------
function loadEnv() {
  const file = path.join(ROOT, ".env.local");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv();
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (.env.local).");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// sources
// ---------------------------------------------------------------------------
const readJson = (rel: string) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
const indexHtml = fs.readFileSync(path.join(ROOT, "templates/index.html"), "utf8");

function constJson<T>(name: string): T {
  const line = indexHtml.split("\n").find((l) => l.startsWith(`const ${name} = `));
  if (!line) throw new Error(`templates/index.html: const ${name} not found`);
  return JSON.parse(line.slice(`const ${name} = `.length).replace(/;\s*$/, "")) as T;
}

type Item = CatalogItem & { onSale?: Record<string, number>; liveVerified?: Record<string, true>; noCode?: Record<string, true> };
type Cfg = Record<string, unknown>;

const DATA = constJson<{ included: Item[]; excluded: Item[] }>("DATA");
const VENDOR_CONFIG = constJson<Record<string, Cfg>>("VENDOR_CONFIG");
const CATEGORIES = constJson<Record<string, { desc: string; peptides: string[] }>>("CATEGORIES");
const PHD = constJson<Record<string, { d: string; u: string }>>("PHD_DESCRIPTIONS");
const saleLine = indexHtml.match(/const SALE_VENDORS = new Set\((\[[^\]]*\])\);/);
if (!saleLine) throw new Error("SALE_VENDORS not found");
const SALE_VENDORS: string[] = JSON.parse(saleLine[1].replace(/'/g, '"'));
const catalog = readJson("data/catalog.json") as { included: Item[] };
const live = readJson("data/live_prices.json") as {
  checked_at: string;
  results: Record<string, Record<string, { price: number | null; regular_price?: number | null; url?: string; error?: string | null; no_code?: boolean } | null>>;
};
const audit = readJson("data/vendor_audit.json") as { _meta: Record<string, unknown>; vendors: Record<string, Record<string, unknown>> };
const sales = readJson("data/vendor_sales.json") as Record<string, unknown>;

// ---------------------------------------------------------------------------
// What the page shows: baseline + live overlay + confirmed-sales rule.
// Ports of applyLiveOverlay() and hideUnconfirmedSales() in index.html.
// ---------------------------------------------------------------------------
const effective: Item[] = structuredClone(DATA.included);
const checkedLive = new Map<string, string>(); // "peptide|format|size|vendor" -> checked_at
const removed: { item: Item; vendor: string; price: number; url?: string; error: string }[] = [];
const k4 = (i: { peptide: string; format: string; size: string }, v: string) => `${i.peptide}|${i.format}|${i.size}|${v}`;
const usdOf = (v: string) => String((VENDOR_CONFIG[v]?.currency as string) || "USD").toUpperCase() === "USD";
const usdLowest = (prices: Record<string, number>) => {
  const vals = Object.entries(prices).filter(([v]) => usdOf(v)).map(([, p]) => p);
  return vals.length ? Math.min(...vals) : null;
};

for (const [vendor, byItem] of Object.entries(live.results || {})) {
  const vals = Object.values(byItem || {});
  const unreachable = vals.length > 0 && vals.every((r) => r == null || r.price == null);
  for (const [key, res] of Object.entries(byItem || {})) {
    if (res == null) continue;
    if (res.price == null && unreachable) continue;
    const [peptide, format, size] = key.split(" | ");
    const match = effective.find((i) => i.peptide === peptide && i.format === format && i.size === size);
    if (!match || !(vendor in match.prices)) continue;
    // A 0.00 reading is a failed check (the page shows "$0.00" today): hide it like a missing price.
    if (res.price == null || !(res.price > 0)) {
      const error = res.price == null ? res.error || "No price found on the last check" : `Last check read a price of ${res.price.toFixed(2)}`;
      removed.push({ item: match, vendor, price: match.prices[vendor], url: res.url || match.vendor_product_urls?.[vendor], error });
      delete match.prices[vendor];
      if (match.vendor_product_urls) delete match.vendor_product_urls[vendor];
      if (match.onSale) delete match.onSale[vendor];
      if (match.liveVerified) delete match.liveVerified[vendor];
      if (match.noCode) delete match.noCode[vendor];
      match.lowest = usdLowest(match.prices);
      continue;
    }
    match.prices[vendor] = res.price;
    (match.liveVerified ||= {})[vendor] = true;
    checkedLive.set(k4(match, vendor), live.checked_at);
    match.lowest = usdLowest(match.prices);
    if (vendor !== "Offline Peptides" && res.regular_price && res.regular_price > res.price) (match.onSale ||= {})[vendor] = res.regular_price;
    if (res.no_code) (match.noCode ||= {})[vendor] = true;
    else if (match.noCode) {
      delete match.noCode[vendor];
      if (!Object.keys(match.noCode).length) delete match.noCode;
    }
  }
}
const SALE_SET = new Set(SALE_VENDORS);
for (const item of effective) {
  if (!item.onSale) continue;
  for (const [vendor, was] of Object.entries(item.onSale)) {
    if (SALE_SET.has(vendor)) continue;
    const now = item.prices[vendor];
    if (now != null && was > now) item.prices[vendor] = was;
    delete item.onSale[vendor];
  }
  if (!Object.keys(item.onSale).length) delete item.onSale;
  item.lowest = usdLowest(item.prices);
}
const shownItems = effective.filter((i) => Object.keys(i.prices).length > 0);

// ---------------------------------------------------------------------------
// rows
// ---------------------------------------------------------------------------
const uuid = () => crypto.randomUUID();

const categoryRows = Object.entries(CATEGORIES).map(([name, c], idx) => ({
  id: uuid(), name, slug: slugify(name), description: c.desc || null, sort_order: idx, visible: true,
}));
const categoryIdByName = new Map(categoryRows.map((c) => [c.name, c.id]));

const allItems: { item: Item; source: "shown" | "excluded" | "catalog-only" }[] = [
  ...DATA.included.map((item) => ({ item, source: "shown" as const })),
  ...DATA.excluded.map((item) => ({ item, source: "excluded" as const })),
  ...catalog.included
    .filter((c) => !DATA.included.some((d) => d.peptide === c.peptide && d.format === c.format && d.size === c.size))
    .map((item) => ({ item, source: "catalog-only" as const })),
];
const compoundNames = [...new Set(allItems.map((x) => x.item.peptide))];
const excludedNames = new Set(DATA.excluded.map((i) => i.peptide));
const shownNames = new Set(DATA.included.map((i) => i.peptide));
const categoryOfCompound = (name: string): string | null => {
  const fromItem = DATA.included.find((i) => i.peptide === name && i.category)?.category;
  if (fromItem && categoryIdByName.has(fromItem)) return fromItem;
  for (const [cat, c] of Object.entries(CATEGORIES)) if (c.peptides.includes(name)) return cat;
  return null;
};
const compoundRows = compoundNames.map((name) => {
  const phd = PHD[name];
  const phdSlug = phd?.u?.match(/\/peptides\/([a-z0-9-]+)\/?$/)?.[1] ?? null;
  const cat = categoryOfCompound(name);
  return {
    id: uuid(),
    name,
    slug: slugify(name),
    category_id: cat ? categoryIdByName.get(cat)! : null,
    formats: [...new Set(allItems.filter((x) => x.item.peptide === name).map((x) => x.item.format))].sort(),
    description: phd?.d ?? null,
    phd_slug: phdSlug,
    verification_notes: null,
    is_excluded: excludedNames.has(name) && !shownNames.has(name),
    visible: true,
    sort_order: 0,
  };
});
const compoundId = new Map(compoundRows.map((c) => [c.name, c.id]));
{
  const slugs = new Map<string, string>();
  for (const c of compoundRows) {
    if (slugs.has(c.slug)) throw new Error(`Duplicate compound slug ${c.slug}: ${slugs.get(c.slug)} / ${c.name}`);
    slugs.set(c.slug, c.name);
  }
}

const sizeNoteRows = DATA.included
  .filter((i) => i.notes)
  .map((i) => ({ id: uuid(), compound_id: compoundId.get(i.peptide)!, format: i.format, size_label: i.size, notes: i.notes! }));

const MODELLED = new Set(["status", "site_url", "tracking_type", "affiliate_link_base", "promo_code", "payment_methods", "shipping_info",
  "shipping_payment_researched", "payment_note", "hidden", "affiliate_path_suffix", "code_discount_pct", "code_disclosure", "extra_links",
  "partner_label", "currency", "ships_to", "ships_to_label", "affiliate_link_style"]);
const vendorRows = Object.entries(VENDOR_CONFIG).map(([name, cfg]) => {
  const a = (audit.vendors[name] || {}) as Record<string, unknown>;
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(cfg)) if (!MODELLED.has(k)) extra[k] = v;
  return {
    id: uuid(),
    name,
    slug: slugify(name),
    visible: !cfg.hidden,
    sort_order: 0,
    site_url: (cfg.site_url as string) ?? null,
    logo_url: null,
    affiliate_status: (cfg.status as string) || "not_applied",
    tracking_type: (cfg.tracking_type as string) ?? null,
    affiliate_link_base: (cfg.affiliate_link_base as string) ?? null,
    affiliate_link_style: (cfg.affiliate_link_style as string) ?? null,
    affiliate_path_suffix: (cfg.affiliate_path_suffix as string) ?? null,
    partner_label: (cfg.partner_label as string) ?? null,
    promo_code: (cfg.promo_code as string) ?? null,
    code_discount_pct: (cfg.code_discount_pct as number) ?? null,
    code_disclosure: (cfg.code_disclosure as string) ?? null,
    allow_sales: SALE_SET.has(name),
    currency: String((cfg.currency as string) || "USD").toUpperCase(),
    ships_to: (cfg.ships_to as string) ?? null,
    ships_to_label: (cfg.ships_to_label as string) ?? null,
    shipping_info: (cfg.shipping_info as string) ?? null,
    payment_methods: (cfg.payment_methods as string[]) ?? null,
    payment_note: (cfg.payment_note as string) ?? null,
    shipping_payment_researched: (cfg.shipping_payment_researched as string) ?? null,
    extra_links: (cfg.extra_links as unknown[]) ?? [],
    origin: (a.origin as string) || "pending",
    coa_status: (a.coa as string) || "pending",
    coa_labs: (a.labs as string[]) || [],
    purity_min: (a.purity_min as number) ?? null,
    purity_max: (a.purity_max as number) ?? null,
    purity_basis: (a.purity_basis as string) ?? null,
    coa_count: (a.coa_count as number) ?? null,
    coa_count_label: (a.coa_count_label as string) ?? null,
    audit_notes: (a.notes as string) ?? null,
    config_extra: extra,
  };
});
const vendorId = new Map(vendorRows.map((v) => [v.name, v.id]));
const vendorCurrency = new Map(vendorRows.map((v) => [v.name, v.currency]));

type OfferInsert = Record<string, unknown>;
const offerRows: OfferInsert[] = [];
const seenOffer = new Set<string>();
let order = 0;
function pushOffer(item: Item, vendor: string, o: Partial<OfferInsert>) {
  const key = k4(item, vendor);
  if (seenOffer.has(key)) return;
  if (!vendorId.has(vendor)) throw new Error(`Offer for unknown vendor ${vendor}`);
  seenOffer.add(key);
  offerRows.push({
    id: uuid(),
    compound_id: compoundId.get(item.peptide),
    vendor_id: vendorId.get(vendor),
    format: item.format,
    size_label: item.size,
    amount_mg: item.amount_mg ?? null,
    currency: vendorCurrency.get(vendor),
    promo_code: null,
    no_code: false,
    is_live: false,
    last_checked_at: null,
    last_check_error: null,
    compare_at_price: null,
    visible: true,
    sort_order: order++,
    ...o,
  });
}
for (const item of shownItems) {
  for (const [vendor, price] of Object.entries(item.prices)) {
    const lv = checkedLive.get(k4(item, vendor));
    pushOffer(item, vendor, {
      price,
      compare_at_price: item.onSale?.[vendor] ?? null,
      product_url: item.vendor_product_urls?.[vendor] ?? null,
      no_code: Boolean(item.noCode?.[vendor]),
      is_live: Boolean(item.liveVerified?.[vendor]),
      last_checked_at: lv ?? null,
    });
  }
}
for (const r of removed) {
  pushOffer(r.item, r.vendor, { price: r.price, product_url: r.url ?? null, visible: false, last_checked_at: live.checked_at, last_check_error: r.error });
}
for (const item of DATA.excluded) {
  for (const [vendor, price] of Object.entries(item.prices)) pushOffer(item, vendor, { price, product_url: item.vendor_product_urls?.[vendor] ?? null });
}
for (const item of catalog.included) {
  for (const [vendor, price] of Object.entries(item.prices)) {
    if (seenOffer.has(k4(item, vendor))) continue;
    pushOffer(item, vendor, { price, product_url: item.vendor_product_urls?.[vendor] ?? null, visible: false });
  }
}

const saleRows = Object.entries(sales)
  .filter(([vendor]) => !vendor.startsWith("_"))
  .flatMap(([vendor, list]) =>
    (list as Record<string, unknown>[]).map((s, idx) => ({
      id: uuid(),
      vendor_id: vendorId.get(vendor),
      gives: s.gives,
      code: s.code ?? null,
      combines_with_our_code: s.combines_with_our_code ?? null,
      exclusions: s.exclusions ?? null,
      starts_at: s.start ?? null,
      ends_at: s.end ?? null,
      source: s.source ?? null,
      verified_on: s.verified ?? null,
      visible: true,
      sort_order: idx,
    }))
  );

// copy blocks: the current template text between <!--cms:key--> markers
const templates = ["index.html", "about.html", "privacy.html", "suppliers.html", "origin-coa-guide.html"].map((f) =>
  fs.readFileSync(path.join(ROOT, "templates", f), "utf8")
);
const copyRows = COPY_BLOCKS.map((b, idx) => {
  let content: string | null = null;
  if (b.key === "disclaimers") content = JSON.stringify(DEFAULT_DISCLAIMERS, null, 2);
  else {
    for (const t of templates) {
      const m = t.match(new RegExp(`<!--cms:${b.key.replace(/\./g, "\\.")}-->([\\s\\S]*?)<!--/cms:${b.key.replace(/\./g, "\\.")}-->`));
      if (m) { content = m[1]; break; }
    }
  }
  if (content === null) throw new Error(`Copy block ${b.key} not found in templates`);
  return { key: b.key, label: b.label, page: b.page, format: b.format, content, enabled: true, sort_order: idx };
});

const redirectRows = DEFAULT_REDIRECTS.map((r) => ({ id: uuid(), ...r, enabled: true, note: "Imported from next.config.ts" }));

// ---------------------------------------------------------------------------
// database
// ---------------------------------------------------------------------------
pg.types.setTypeParser(1082, (v: string) => v); // date -> 'YYYY-MM-DD'
pg.types.setTypeParser(1184, (v: string) => v); // timestamptz -> string
const url = process.env.DATABASE_URL!;
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();

const CONTENT_TABLES = ["offers", "size_notes", "sales_banners", "compounds", "categories", "vendors", "site_copy", "seo_pages", "redirects"];

async function insertMany(table: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const chunk = 200;
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const values: unknown[] = [];
    const tuples = part.map((r) => `(${cols.map((c) => {
      const v = r[c];
      values.push(c === "extra_links" || c === "config_extra" ? JSON.stringify(v) : v);
      return `$${values.length}`;
    }).join(", ")})`);
    await client.query(`insert into public.${table} (${cols.map((c) => `"${c}"`).join(", ")}) values ${tuples.join(", ")}`, values);
  }
}

async function countRows(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of CONTENT_TABLES) out[t] = Number((await client.query(`select count(*) from public.${t}`)).rows[0].count);
  return out;
}

if (!args.has("--verify")) {
  const before = await countRows();
  const nonEmpty = Object.entries(before).filter(([, n]) => n > 0);
  if (nonEmpty.length && !args.has("--replace")) {
    console.error(`Content tables are not empty (${nonEmpty.map(([t, n]) => `${t}: ${n}`).join(", ")}). Re-run with --replace to wipe and re-import.`);
    await client.end();
    process.exit(1);
  }
  await client.query("begin");
  try {
    if (args.has("--replace")) for (const t of CONTENT_TABLES) await client.query(`delete from public.${t}`);
    await insertMany("categories", categoryRows);
    await insertMany("compounds", compoundRows);
    await insertMany("size_notes", sizeNoteRows);
    await insertMany("vendors", vendorRows);
    await insertMany("offers", offerRows);
    await insertMany("sales_banners", saleRows);
    await insertMany("site_copy", copyRows);
    await insertMany("redirects", redirectRows);
    await client.query(
      `insert into public.audit_log (actor_email, action, entity, summary, after) values ($1, 'import', 'cms', $2, $3)`,
      ["scripts/cms-import.ts", "One-time import from templates/*.html and data/*.json", JSON.stringify({ offers: offerRows.length, vendors: vendorRows.length, compounds: compoundRows.length })]
    );
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
}

// ---------------------------------------------------------------------------
// verify: read back, rebuild with the site's builder, compare with the source
// ---------------------------------------------------------------------------
const q = async <T>(sql: string) => (await client.query(sql)).rows as T[];
const rows: CmsRows = {
  categories: await q("select * from public.categories"),
  compounds: await q("select * from public.compounds"),
  sizeNotes: await q("select * from public.size_notes"),
  vendors: await q("select * from public.vendors"),
  offers: await q("select * from public.offers"),
  sales: await q("select * from public.sales_banners"),
};
const built = buildPageData(rows);
const counts = await countRows();

// public (anon) view, through RLS
await client.query("begin");
await client.query("set local role anon");
const anon: Record<string, number> = {};
for (const t of CONTENT_TABLES) anon[t] = Number((await client.query(`select count(*) from public.${t}`)).rows[0].count);
let anonWriteBlocked = false;
try { await client.query("update public.offers set price = price where false"); } catch { anonWriteBlocked = true; }
let anonAdminsBlocked = false;
try { await client.query("select 1 from public.admins limit 1"); } catch { anonAdminsBlocked = true; }
await client.query("rollback");

const norm = (v: unknown): unknown => {
  if (v === undefined || v === null) return null;
  if (Array.isArray(v)) return v.map(norm);
  if (typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const x = norm((v as Record<string, unknown>)[k]);
      if (x !== null && !(typeof x === "object" && !Array.isArray(x) && Object.keys(x as object).length === 0)) o[k] = x;
    }
    return o;
  }
  return v;
};
const same = (a: unknown, b: unknown) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const itemKey = (i: { peptide: string; format: string; size: string }) => `${i.peptide}|${i.format}|${i.size}`;

const diffs: Record<string, string[]> = {};
const addDiff = (field: string, msg: string) => (diffs[field] ||= []).push(msg);
const builtByKey = new Map(built.DATA.included.map((i) => [itemKey(i), i]));
const categoryNameOf = (name: string) => categoryOfCompound(name);
for (const want of shownItems) {
  const got = builtByKey.get(itemKey(want));
  if (!got) { addDiff("missing item", itemKey(want)); continue; }
  for (const f of ["prices", "onSale", "liveVerified", "noCode", "vendor_product_urls", "notes", "amount_mg", "lowest"] as const) {
    if (!same(got[f], want[f])) addDiff(f, `${itemKey(want)}: got ${JSON.stringify(got[f])} want ${JSON.stringify(want[f])}`);
  }
  if (got.category !== (want.category ?? null)) {
    if (!want.category && got.category === categoryNameOf(want.peptide)) addDiff("category (was blank, now the compound's)", itemKey(want));
    else addDiff("category", `${itemKey(want)}: got ${got.category} want ${want.category}`);
  }
}
for (const got of built.DATA.included) if (!shownItems.some((w) => itemKey(w) === itemKey(got))) addDiff("extra item", itemKey(got));
const wantExcluded = DATA.excluded.map((i) => i.peptide).sort();
if (!same(built.DATA.excluded.map((i) => i.peptide).sort(), wantExcluded)) addDiff("excluded", JSON.stringify(built.DATA.excluded.map((i) => i.peptide)));

const visibleCfg = Object.fromEntries(Object.entries(VENDOR_CONFIG).filter(([, c]) => !c.hidden));
for (const [name, cfg] of Object.entries(visibleCfg)) {
  if (!same(built.VENDOR_CONFIG[name], cfg)) addDiff("VENDOR_CONFIG", `${name}: got ${JSON.stringify(norm(built.VENDOR_CONFIG[name]))} want ${JSON.stringify(norm(cfg))}`);
}
if (Object.keys(built.VENDOR_CONFIG).length !== Object.keys(visibleCfg).length) addDiff("VENDOR_CONFIG", "vendor count differs");
if (!same(built.CATEGORIES, CATEGORIES)) addDiff("CATEGORIES", "differs");
if (!same(built.PHD_DESCRIPTIONS, PHD)) addDiff("PHD_DESCRIPTIONS", "differs");
for (const [name, a] of Object.entries(audit.vendors)) if (!same(built.AUDIT_VENDORS[name], a)) addDiff("vendor_audit", `${name}: got ${JSON.stringify(built.AUDIT_VENDORS[name])} want ${JSON.stringify(a)}`);
const wantSales = Object.fromEntries(Object.entries(sales).filter(([k]) => !k.startsWith("_")));
if (!same(built.VENDOR_SALES, wantSales)) addDiff("vendor_sales", JSON.stringify(built.VENDOR_SALES).slice(0, 300));
if (!same([...built.SALE_VENDORS].sort(), [...SALE_VENDORS].sort())) addDiff("SALE_VENDORS", JSON.stringify(built.SALE_VENDORS));

const sourceOffers = DATA.included.reduce((n, i) => n + Object.keys(i.prices).length, 0);
const table = [
  ["categories", Object.keys(CATEGORIES).length, "CATEGORIES in index.html"],
  ["compounds", compoundNames.length, `${shownNames.size} shown + excluded/hidden-only`],
  ["size_notes", sizeNoteRows.length, "items with notes"],
  ["vendors", Object.keys(VENDOR_CONFIG).length, "vendor_config.json (1 hidden)"],
  ["offers", offerRows.length, `${sourceOffers} in DATA (${shownItems.reduce((n, i) => n + Object.keys(i.prices).length, 0)} shown after the live snapshot) + removed/hidden`],
  ["sales_banners", saleRows.length, "vendor_sales.json"],
  ["site_copy", copyRows.length, "marked template regions + disclaimers"],
  ["seo_pages", 0, "none (page defaults stay in code)"],
  ["redirects", redirectRows.length, "next.config.ts redirects"],
];
console.log("\nTable           rows (public)  source");
for (const [t, src, note] of table) {
  console.log(`${String(t).padEnd(15)} ${String(counts[t as string]).padStart(5)} (${String(anon[t as string]).padStart(4)})  ${src}  — ${note}`);
}
console.log(`\nVisible offers rebuilt into DATA: ${built.DATA.included.reduce((n, i) => n + Object.keys(i.prices).length, 0)} prices in ${built.DATA.included.length} items (+${built.DATA.excluded.length} excluded)`);
console.log(`Offers hidden: ${removed.filter((r) => !r.error.startsWith("Last check read")).length} dropped by the Dec live snapshot, ${removed.filter((r) => r.error.startsWith("Last check read")).length} read as 0.00, ${offerRows.filter((o) => !o.visible).length - removed.length} from the hidden vendor`);
console.log(`Anon can write: ${!anonWriteBlocked}   anon can read admins: ${!anonAdminsBlocked}`);
console.log("\nRound-trip check (Supabase -> page data vs what the site shows today):");
if (!Object.keys(diffs).length) console.log("  identical");
for (const [field, list] of Object.entries(diffs)) {
  console.log(`  ${field}: ${list.length}`);
  for (const m of list.slice(0, 3)) console.log(`    ${m.slice(0, 260)}`);
}
await client.end();
