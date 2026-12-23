/**
 * Catalogue search, shared by the Site Guide chat (/api/site-guide).
 *
 * The same rules as the home page search in templates/index.html
 * (normSearch … matchesSearch, and the ranking in render()). Keep the two in
 * step: SEARCH_ALIASES and SEARCH_FORMATS below are copied from the template.
 */

export interface SearchItem {
  peptide: string;
  format: string;
  size: string;
  amount_mg?: number | null;
  prices: Record<string, number>;
  category?: string | null;
}

export const SEARCH_ALIASES: Record<string, string[]> = {
  // Brand names of the approved medicine a compound is the ingredient of
  'ozempic': ['semaglutide'], 'wegovy': ['semaglutide'], 'rybelsus': ['semaglutide'],
  'mounjaro': ['tirzepatide'], 'zepbound': ['tirzepatide'],
  'egrifta': ['tesamorelin'],
  'scenesse': ['melanotan i'], 'afamelanotide': ['melanotan i'],
  'vyleesi': ['pt-141'],
  'viagra': ['sildenafil'],

  // Vendors' own coded names
  'glp-3': ['retatrutide'], 'glp3': ['retatrutide'], 'glp-3 rt': ['retatrutide'],
  'glp-2': ['tirzepatide'], 'glp2': ['tirzepatide'], 'glp-2 tz': ['tirzepatide'],
  'glp-1 sm': ['semaglutide'], 'glp-1': ['semaglutide'], 'glp1': ['semaglutide'],
  // Former card names, folded into the plain-name cards (Oct 2026)
  'dual agonist': ['tirzepatide'], 'triple agonist': ['retatrutide'],
  'klow 80': ['klow'], 'klow80': ['klow'], 'klow 90': ['klow'], 'klow90': ['klow'], '10/10/50/10': ['klow'],

  // Alternate spellings and second names
  'epithalon': ['epitalon'], 'epithalone': ['epitalon'],
  'mod grf': ['cjc-1295'], 'modgrf': ['cjc-1295'], 'mod grf 1-29': ['cjc-1295'],
  'thymalfasin': ['thymosin alpha-1'],
  'tb500': ['tb-500'], 'thymosin beta': ['tb-500'],
  'bpc157': ['bpc-157'], 'pentadecapeptide': ['bpc-157'],
  'ghk': ['ghk-cu'],
  'mt2': ['melanotan ii'], 'mt-ii': ['melanotan ii'],
  'ss31': ['ss-31'], 'elamipretide': ['ss-31'],
  'ibutamoren': ['mk-677'], 'ostarine': ['mk-2866'],
  'cibinetide': ['ara-290'],
  'methylcobalamin': ['methyl b12'], 'b-12': ['methyl b12'],
  'motsc': ['mots-c'], 'mots c': ['mots-c'],
  'igf1': ['igf-1'], 'igf': ['igf-1'],

  'bac water': ['bacteriostatic'], 'bacwater': ['bacteriostatic'],
  'glow': ['glow'],

  // Compound-class words → the matching catalog shelf. Classes only: health
  // goals (weight loss, healing, sleep, libido…) are deliberately not mapped
  // to products.
  'incretin': ['5-amino-1mq', 'aod-9604', 'cagrilintide', 'glp-1', 'glp-3 triple', 'orforglipron', 'retatrutide', 'slu-pp-332', 'semaglutide', 'tesofensine', 'tirzepatide'],
  'metabolic pathway': ['5-amino-1mq', 'aod-9604', 'cagrilintide', 'glp-1', 'glp-3 triple', 'orforglipron', 'retatrutide', 'slu-pp-332', 'semaglutide', 'tesofensine', 'tirzepatide'],
  'amylin': ['5-amino-1mq', 'aod-9604', 'cagrilintide', 'glp-1', 'glp-3 triple', 'orforglipron', 'retatrutide', 'slu-pp-332', 'semaglutide', 'tesofensine', 'tirzepatide'],
  'growth hormone': ['cjc-1295', 'cjc-1295 with dac', 'follistatin-344', 'ghrp-2', 'ghrp-6', 'hexarelin', 'igf-1 lr3', 'ipamorelin', 'mk-677', 'sermorelin', 'tesamorelin'],
  'gh secretagogue': ['cjc-1295', 'cjc-1295 with dac', 'follistatin-344', 'ghrp-2', 'ghrp-6', 'hexarelin', 'igf-1 lr3', 'ipamorelin', 'mk-677', 'sermorelin', 'tesamorelin'],
  'ghrh': ['cjc-1295', 'cjc-1295 with dac', 'follistatin-344', 'ghrp-2', 'ghrp-6', 'hexarelin', 'igf-1 lr3', 'ipamorelin', 'mk-677', 'sermorelin', 'tesamorelin'],
  'secretagogue': ['cjc-1295', 'cjc-1295 with dac', 'follistatin-344', 'ghrp-2', 'ghrp-6', 'hexarelin', 'igf-1 lr3', 'ipamorelin', 'mk-677', 'sermorelin', 'tesamorelin'],
  'igf axis': ['cjc-1295', 'cjc-1295 with dac', 'follistatin-344', 'ghrp-2', 'ghrp-6', 'hexarelin', 'igf-1 lr3', 'ipamorelin', 'mk-677', 'sermorelin', 'tesamorelin'],
  'thymosin': ['ara-290', 'bpc-157', 'ghk-cu', 'glow blend', 'klow', 'kpv', 'll-37', 'tb-500', 'thymosin alpha-1', 'vip', 'wolverine'],
  'peptide fragment': ['ara-290', 'bpc-157', 'ghk-cu', 'glow blend', 'klow', 'kpv', 'll-37', 'tb-500', 'thymosin alpha-1', 'vip', 'wolverine'],
  'neuropeptide': ['dsip', 'dihexa', 'pinealon', 'selank', 'semax'],
  'mitochondria': ['epitalon', 'foxo4-dri', 'ghk-cu', 'glutathione', 'humanin', 'mots-c', 'methyl b12', 'nad+', 'snap-8', 'ss-31', 'thymalin', 'vesugen'],
  'mitochondrial': ['epitalon', 'foxo4-dri', 'ghk-cu', 'glutathione', 'humanin', 'mots-c', 'methyl b12', 'nad+', 'snap-8', 'ss-31', 'thymalin', 'vesugen'],
  'bioregulator': ['epitalon', 'foxo4-dri', 'ghk-cu', 'glutathione', 'humanin', 'mots-c', 'methyl b12', 'nad+', 'snap-8', 'ss-31', 'thymalin', 'vesugen'],
  'cofactor': ['epitalon', 'foxo4-dri', 'ghk-cu', 'glutathione', 'humanin', 'mots-c', 'methyl b12', 'nad+', 'snap-8', 'ss-31', 'thymalin', 'vesugen'],
  'melanocortin': ['gonadorelin', 'hcg', 'kisspeptin', 'melanotan i', 'melanotan ii', 'oxytocin', 'pt-141', 'sildenafil citrate'],
  'gonadotropin': ['gonadorelin', 'hcg', 'kisspeptin', 'melanotan i', 'melanotan ii', 'oxytocin', 'pt-141', 'sildenafil citrate'],
  'hpg axis': ['gonadorelin', 'hcg', 'kisspeptin', 'melanotan i', 'melanotan ii', 'oxytocin', 'pt-141', 'sildenafil citrate'],
};
// Every compound-name fragment a query should also match against.
function aliasTargets(q: string): string[] {
  const out: string[] = [];
  for (const [alias, targets] of Object.entries(SEARCH_ALIASES)) {
    if (alias.includes(q) || q.includes(alias)) out.push(...targets);
  }
  return out;
}

// Lower-case and drop spaces, hyphens and punctuation, so "bpc 157",
// "bpc157" and "BPC-157" all compare the same way.
export function normSearch(s: unknown): string {
  return String(s || "").toLowerCase().replace(/[\s\-_.,\/()]+/g, "");
}

export const SEARCH_FORMATS: Record<string, string> = {
  vial: 'Vial', vials: 'Vial', injectable: 'Vial', injectables: 'Vial', lyophilized: 'Vial', lyophilised: 'Vial',
  nasal: 'Nasal', spray: 'Nasal', sprays: 'Nasal',
  capsule: 'Capsules', capsules: 'Capsules', caps: 'Capsules',
  oral: 'Oral', tablet: 'Oral', tablets: 'Oral',
  water: 'Water',
};const SIZE_RE = /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|ug|iu|ml|g)(?![a-z])/gi;

type SizeToken = { mg: number } | { v: number; u: string };
type SizeWant = SizeToken | { any: number };

// Size tokens as { mg } for weights (mcg and g converted) or { v, u } otherwise.
function sizeTokens(text: unknown): SizeToken[] {
  const out: SizeToken[] = [];
  String(text || "")
    .toLowerCase()
    .replace(SIZE_RE, (_m, num: string, unit: string) => {
      const v = parseFloat(num);
      if (unit === "mg") out.push({ mg: v });
      else if (unit === "g") out.push({ mg: v * 1000 });
      else if (unit === "mcg" || unit === "ug" || unit === "µg") out.push({ mg: v / 1000 });
      else out.push({ v, u: unit });
      return "";
    });
  return out;
}

export interface ParsedSearch {
  sizes: SizeToken[];
  formats: Set<string>;
  text: string;
}

// Splits a (lower-cased, trimmed) query into formats, sizes and the remaining text.
export function parseSearch(q: string): ParsedSearch {
  const sizes = sizeTokens(q);
  const formats = new Set<string>();
  const text = q
    .replace(SIZE_RE, " ")
    .split(/\s+/)
    .filter((w) => {
      if (SEARCH_FORMATS[w]) {
        formats.add(SEARCH_FORMATS[w]);
        return false;
      }
      return true;
    })
    .join(" ")
    .trim();
  return { sizes, formats, text };
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;

function sizeMatches(item: SearchItem, want: SizeWant): boolean {
  // The size label before any "(…)" note: "10mg (5/5mg)" is a 10mg listing.
  const leadText = String(item.size || "").split("(")[0];
  let lead = sizeTokens(leadText);
  // In a "50mg/10mg" combo the first amount is the listing's size, so "10mg" doesn't pull in a 50mg combo.
  if (leadText.includes("/")) lead = lead.slice(0, 1);
  if ("any" in want) {
    if (typeof item.amount_mg === "number" && same(item.amount_mg, want.any)) return true;
    return lead.some((t) => same("mg" in t ? t.mg : t.v, want.any));
  }
  if ("mg" in want) {
    if (typeof item.amount_mg === "number" && same(item.amount_mg, want.mg)) return true;
    return lead.some((t) => "mg" in t && same(t.mg, want.mg));
  }
  return lead.some((t) => "u" in t && t.u === want.u && t.v === want.v);
}

const isNumberWord = (w: string) => /^\d+(?:\.\d+)?$/.test(w);

/** A matcher over one catalogue (it caches which words hit a compound name). */
export function createSearch(items: SearchItem[]) {
  // The query (or one word of it) against the compound name and aliases.
  const nameMatches = (item: SearchItem, q: string): boolean => {
    const name = item.peptide.toLowerCase();
    if (name.includes(q)) return true;
    const nq = normSearch(q);
    if (nq && normSearch(name).includes(nq)) return true;
    return aliasTargets(q).some((t) => name.includes(t));
  };
  const nameHits = new Map<string, boolean>();
  const anyNameMatches = (q: string): boolean => {
    if (!nameHits.has(q)) nameHits.set(q, items.some((i) => nameMatches(i, q)));
    return nameHits.get(q)!;
  };
  // …and against vendors and the category (3+ characters; a category only for
  // words that aren't in any compound name).
  const textMatches = (item: SearchItem, q: string): boolean => {
    if (nameMatches(item, q)) return true;
    const nq = normSearch(q);
    if (nq.length >= 3) {
      if (item.prices && Object.keys(item.prices).some((v) => normSearch(v).includes(nq))) return true;
      if (item.category && !anyNameMatches(q) && normSearch(item.category).includes(nq)) return true;
    }
    return false;
  };
  // One word of a longer query. A bare number that isn't part of a name is a size: "tirz 30" = 30mg.
  const wordMatches = (item: SearchItem, w: string) => textMatches(item, w) || (isNumberWord(w) && sizeMatches(item, { any: parseFloat(w) }));
  // Several words: each has to match something ("bpc alpha" = BPC sold by Alpha).
  const wordsMatch = (item: SearchItem, text: string) => {
    const words = text.split(/\s+/).filter(Boolean);
    return words.length > 1 && words.some((w) => !isNumberWord(w)) && words.every((w) => wordMatches(item, w));
  };

  /** q: the visitor's text, lower-cased and trimmed (as the home page does). */
  function matches(item: SearchItem, q: string): boolean {
    if (textMatches(item, q)) return true;
    const p = parseSearch(q);
    if (!p.sizes.length && !p.formats.size) return wordsMatch(item, p.text);
    if (p.formats.size && !p.formats.has(item.format)) return false;
    if (p.sizes.length && !p.sizes.some((sz) => sizeMatches(item, sz))) return false;
    if (!p.text) return true;
    return textMatches(item, p.text) || wordsMatch(item, p.text);
  }

  /** Names that start with the search first, then names containing it, then the rest (as on the home page). */
  function rank(peptide: string, q: string): number {
    const nq = normSearch(parseSearch(q).text || q);
    const n = normSearch(peptide);
    return n.startsWith(nq) ? 0 : n.includes(nq) ? 1 : 2;
  }

  return { matches, rank, nameMatches, anyNameMatches };
}
