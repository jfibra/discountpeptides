import { slugify, type CatalogItem, type VendorConfig } from "@/lib/cms/build";
import { clientIp, json, memoryLimiter, readJson, sameOrigin } from "@/lib/engagement/server";
import { createSearch, normSearch, parseSearch } from "@/lib/search/catalog-search";
import { getGuideCatalog, type GuideCatalog } from "@/lib/search/site-catalog";

/**
 * Site Guide chat (public/site-guide-widget.js). Answers from the same
 * catalogue search as the home page, plus a few fixed answers for the chat's
 * buttons. No AI, nothing stored, and never doses, uses or effects.
 *
 * POST { message } → { reply, links?: [{ label, href, note? }] }
 */

interface Link {
  label: string;
  href: string;
  note?: string;
}
interface Answer {
  reply: string;
  links?: Link[];
}

const MAX_RESULTS = 6;
const allow = memoryLimiter(60, 5 * 60_000);

// Questions about using a compound get the same answer as the rest of the site: research use only.
const HEALTH_RE =
  /\b(dose|doses|dosage|dosing|micro-?dos\w*|inject\w*|reconstitut\w*|mix(ing)?|how much|how many|side[- ]?effects?|cycles?|protocols?|stack(ing)?|should i|can i (take|use)|is it safe|safe to|safety|for me|treat\w*|cure\w*|benefits?|results|weight[- ]?loss|lose weight|fat[- ]?loss|heal(ing)?|recovery|muscle|libido|sleep|anxiety|depress\w*|pain|tendon|injury|anti[- ]?aging|longevity|bodybuilding)\b/i;

// Words people wrap around a search ("cheapest bpc 10mg please"). Dropped only when the full text finds nothing.
const FILLER = new Set(
  "show me find search look looking for the a an price prices cost costs cheapest cheap lowest best buy where can i get do you have has any of in on is are what which list please stock available from sold sell sells by at who with there here".split(" ")
);

const CURRENCY_PREFIX: Record<string, string> = { USD: "$", CAD: "CA$", AUD: "A$", NZD: "NZ$", EUR: "€", GBP: "£" };
const ORIGIN_LABEL: Record<string, string> = {
  us: "US-Made",
  cn_us: "CN API · US Vial",
  cn: "CN-Made",
  eu: "EU-Made",
  pending: "Origin pending",
};
const COA_LABEL: Record<string, string> = {
  verified: "3rd-party lab verified",
  listed: "3rd-party COAs listed",
  vendor: "vendor / in-house COA only",
  on_request: "COA on request",
  pending: "COA not on file (ask the seller)",
};

const currencyOf = (cfg: VendorConfig | undefined) => String(cfg?.currency || "USD").toUpperCase();
function money(v: number, currency: string): string {
  const prefix = CURRENCY_PREFIX[currency];
  return prefix ? prefix + v.toFixed(2).replace(/\.00$/, "") : `${currency} ${v.toFixed(2)}`;
}

const SEARCH_HINT = "Try a compound (BPC-157), a vendor (Royal Peptides), a format (nasal, vial) or a size (10mg).";
const RUO = "Research use only. Not for human or animal consumption.";

const FIXED: Record<string, () => Answer> = {
  "what can a coa prove?": () => ({
    reply:
      "A certificate of analysis (COA) reports one lab's results for one batch: HPLC purity (how much of the sample is the target peptide), LC-MS identity (that it's the molecule on the label) and sometimes net fill, endotoxin and heavy metals.\n\n" +
      "It only describes the vial you receive if the lot number matches. Where the lab prints a verification key, you can look the report up on the lab's own site. Vendors marked “COA not on file” have no COA on file with us: ask the seller for one.",
    links: [{ label: "Origin & COA guide", href: "/origin-coa-guide" }],
  }),
  "how vendors test": () => ({
    reply:
      "Each vendor row on the price list shows a COA status and, where we hold reports, the testing lab and a 95–100% purity bar. Independent labs rank above in-house sheets. Origin badges are our assumption from public info, not confirmed by the vendor.\n\n" +
      "Before you buy: ask where the raw API is made, ask for the batch COA, check it with the lab, and match the lot number to your vial.",
    links: [{ label: "Origin & COA guide (with the vendor audit)", href: "/origin-coa-guide" }],
  }),
  "ask about a peptide": () => ({ reply: "Type a compound name, optionally with a size or format, e.g. “BPC-157”, “tirzepatide 30mg” or “semaglutide nasal”." }),
  "ask about a vendor": () => ({ reply: "Type a vendor's name, e.g. “Royal Peptides” or “Peptide Titans”, for their listings, shipping and payment notes." }),
  "back to price list": () => ({ reply: "Here's the price list.", links: [{ label: "All peptides", href: "/" }] }),
  "back to peptides": () => ({ reply: "Here's the price list.", links: [{ label: "All peptides", href: "/" }] }),
};

function listSuppliers(cat: GuideCatalog): Answer {
  const names = Object.keys(cat.vendors).sort((a, b) => a.localeCompare(b));
  return {
    reply: `${names.length} suppliers are on the site:\n${names.join(" · ")}\n\nType one of the names for their listings, shipping and payment notes.`,
    links: [{ label: "Suppliers directory", href: "/suppliers" }],
  };
}

function vendorAnswer(cat: GuideCatalog, vendor: string): Answer {
  const cfg = cat.vendors[vendor] || {};
  const listings = cat.items.filter((i) => (i.prices?.[vendor] ?? 0) > 0);
  const compounds = new Set(listings.map((i) => i.peptide));
  const lines = [`${vendor} lists ${listings.length} product${listings.length === 1 ? "" : "s"} across ${compounds.size} compound${compounds.size === 1 ? "" : "s"} on this site.`];
  const currency = currencyOf(cfg);
  if (currency !== "USD") lines.push(`Prices are in ${currency}${cfg.ships_to_label ? ` (${cfg.ships_to_label})` : ""}.`);
  const audit = cat.audit[vendor];
  if (audit) {
    const origin = ORIGIN_LABEL[audit.origin] || audit.origin;
    const coa = COA_LABEL[audit.coa] || audit.coa;
    const purity = audit.purity_min != null ? `, purity ${audit.purity_min}${audit.purity_max != null && audit.purity_max !== audit.purity_min ? `–${audit.purity_max}` : ""}%` : "";
    lines.push(`Testing: ${coa}${audit.labs?.length ? ` (${audit.labs.join(", ")})` : ""}${purity}. Origin badge: ${origin} (our assumption from public info).`);
  }
  if (typeof cfg.shipping_info === "string" && cfg.shipping_info) lines.push(`Shipping: ${cfg.shipping_info}`);
  const pay = Array.isArray(cfg.payment_methods) ? (cfg.payment_methods as string[]) : [];
  if (pay.length || cfg.payment_note) lines.push(`Payment: ${[pay.join(", "), cfg.payment_note].filter(Boolean).join(". ")}`);
  if (typeof cfg.shipping_payment_researched === "string") lines.push(`(Shipping and payment checked ${cfg.shipping_payment_researched}; confirm with the vendor.)`);
  return {
    reply: lines.join("\n"),
    links: [
      { label: `Prices from ${vendor}`, href: `/?vendor=${encodeURIComponent(vendor)}` },
      { label: "Suppliers directory", href: "/suppliers" },
    ],
  };
}

function categoryAnswer(cat: GuideCatalog, name: string): Answer {
  const shelf = cat.categories[name];
  const compounds = [...new Set(cat.items.filter((i) => i.category === name && Object.keys(i.prices || {}).length).map((i) => i.peptide))].sort((a, b) =>
    a.localeCompare(b)
  );
  const desc = shelf?.desc ? `${shelf.desc.split(/(?<=\.)\s/)[0]}\n\n` : "";
  return {
    reply: `${desc}${compounds.length} compounds on the ${name} shelf:`,
    links: [
      ...compounds.slice(0, 8).map((c) => ({ label: c, href: `/peptides/${slugify(c)}` })),
      { label: compounds.length > 8 ? `All ${compounds.length} on the price list` : "See the shelf on the price list", href: `/?category=${encodeURIComponent(name)}` },
    ],
  };
}

/**
 * Cards as on the home page: one per compound and format, with its matched
 * sizes and the lowest price, or the named vendor's price when the question
 * names one ("bpc from alpha").
 */
function results(
  cat: GuideCatalog,
  items: CatalogItem[],
  q: string,
  shown: string,
  rank: (p: string, q: string) => number,
  focus: Set<string>
): Answer {
  const groups = new Map<string, { peptide: string; format: string; sizes: string[]; vendors: Set<string>; usd: [number, string] | null; other: [number, string] | null }>();
  for (const i of items) {
    const key = `${i.peptide}|||${i.format}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { peptide: i.peptide, format: i.format, sizes: [], vendors: new Set(), usd: null, other: null }));
    if (!g.sizes.includes(i.size)) g.sizes.push(i.size);
    for (const [vendor, price] of Object.entries(i.prices || {})) {
      if (!(price > 0)) continue;
      g.vendors.add(vendor);
      if (focus.size && !focus.has(vendor)) continue;
      const slot = currencyOf(cat.vendors[vendor]) === "USD" ? "usd" : "other";
      if (!g[slot] || price < g[slot]![0]) g[slot] = [price, vendor];
    }
  }
  const list = [...groups.values()].filter((g) => g.vendors.size).sort((a, b) => rank(a.peptide, q) - rank(b.peptide, q) || a.peptide.localeCompare(b.peptide) || a.format.localeCompare(b.format));
  const links: Link[] = list.slice(0, MAX_RESULTS).map((g) => {
    const best = g.usd || g.other;
    const price = best ? `${focus.size ? "" : "from "}${money(best[0], currencyOf(cat.vendors[best[1]]))} at ${best[1]}` : "";
    const sizes = g.sizes.length > 3 ? `${g.sizes.slice(0, 3).join(", ")} +${g.sizes.length - 3} more` : g.sizes.join(", ");
    return { label: `${g.peptide} · ${g.format}`, href: `/peptides/${slugify(g.peptide)}`, note: [sizes, price, `${g.vendors.size} vendor${g.vendors.size === 1 ? "" : "s"}`].filter(Boolean).join(" · ") };
  });
  links.push({ label: list.length > MAX_RESULTS ? `See all ${list.length} on the price list` : "Open these on the price list", href: `/?q=${encodeURIComponent(shown)}` });
  const n = list.length;
  return {
    reply: `${n} match${n === 1 ? "" : "es"} for “${shown}” (${items.length} listing${items.length === 1 ? "" : "s"}). Prices are vendors' list prices before any code; open one for every vendor and size.`,
    links,
  };
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Compound names close to a misspelt query ("semiglutide" → Semaglutide). */
function suggestions(cat: GuideCatalog, q: string): string[] {
  const nq = normSearch(q);
  if (nq.length < 4) return [];
  const limit = nq.length >= 8 ? 2 : 1;
  const scored = [...new Set(cat.items.map((i) => i.peptide))]
    .map((name) => {
      const n = normSearch(name);
      return { name, d: Math.min(levenshtein(nq, n), levenshtein(nq, n.slice(0, nq.length))) };
    })
    .filter((s) => s.d <= limit)
    .sort((a, b) => a.d - b.d || a.name.length - b.name.length);
  return scored.slice(0, 3).map((s) => s.name);
}

function answer(cat: GuideCatalog, message: string): Answer {
  const shown = message.replace(/\s+/g, " ").trim();
  const q = shown.toLowerCase();
  if (!q) return { reply: `What are you looking for? ${SEARCH_HINT}` };

  const fixed = FIXED[q];
  if (fixed) return fixed();
  if (q === "list suppliers") return listSuppliers(cat);

  if (HEALTH_RE.test(q)) {
    return {
      reply: `I can't help with doses, uses or effects: this site compares listings and prices for research compounds only. ${RUO}\n\n${SEARCH_HINT}`,
    };
  }

  const shelf = Object.keys(cat.categories).find((c) => c.toLowerCase() === q);
  if (shelf) return categoryAnswer(cat, shelf);

  const search = createSearch(cat.items);
  const priced = cat.items.filter((i) => Object.keys(i.prices || {}).length > 0);

  // A vendor's name on its own: their notes rather than every product they sell.
  const vendorQuery = (text: string) => {
    const nq = normSearch(text);
    if (nq.length < 3 || search.anyNameMatches(text)) return null;
    const hits = Object.keys(cat.vendors).filter((v) => normSearch(v).includes(nq));
    return hits.length ? hits : null;
  };

  const stripped = q
    .replace(/[?!.,]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
    .join(" ");
  for (const text of stripped && stripped !== q ? [q, stripped] : [q]) {
    const vendors = vendorQuery(text);
    if (vendors?.length === 1) return vendorAnswer(cat, vendors[0]);
    if (vendors && vendors.length <= 6) {
      return {
        reply: `${vendors.length} suppliers match “${shown}”. Pick one:`,
        links: vendors.map((v) => ({ label: v, href: `/?vendor=${encodeURIComponent(v)}` })),
      };
    }
    const hits = priced.filter((i) => search.matches(i, text));
    if (hits.length) {
      // Vendors named in the question: words that are part of a vendor's name and of no compound's.
      const words = parseSearch(text)
        .text.split(/\s+/)
        .filter((w) => normSearch(w).length >= 3 && !/^\d+(\.\d+)?$/.test(w) && !search.anyNameMatches(w));
      const focus = new Set(Object.keys(cat.vendors).filter((v) => words.some((w) => normSearch(v).includes(normSearch(w)))));
      return results(cat, hits, text, text === q ? shown : text, search.rank, focus);
    }
  }

  const near = suggestions(cat, stripped || q);
  return {
    reply: `No matches for “${shown}”.${near.length ? " Did you mean:" : ""}${near.length ? "" : ` ${SEARCH_HINT}`}`,
    links: near.length ? near.map((n) => ({ label: n, href: `/peptides/${slugify(n)}` })) : [{ label: "Browse every peptide", href: "/" }],
  };
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ reply: "Not allowed." }, 403);
  if (!allow(clientIp(request))) return json({ reply: "That's a lot of questions at once. Please wait a minute and try again." }, 429);
  const body = await readJson(request, 4000);
  const message = typeof body?.message === "string" ? body.message.slice(0, 200) : "";
  try {
    return json(answer(await getGuideCatalog(), message));
  } catch (err) {
    console.error("[site-guide]", err);
    return json({ reply: "The guide couldn't load the catalogue just now. Please try again, or browse the price list." }, 500);
  }
}
