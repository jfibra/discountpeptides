/**
 * Built-in content the site falls back to when Supabase isn't configured or
 * can't be reached. The one-time import copies these into Supabase.
 * Dependency-free (also run directly by Node in scripts/cms-import.ts).
 */

export interface Disclaimer {
  title: string;
  body: string;
}

/** Site-wide Disclaimers (wording supplied by the site owner). */
export const DEFAULT_DISCLAIMERS: Disclaimer[] = [
  {
    title: "We earn commissions.",
    body: 'Discounts Peptides earns a commission on purchases made through the affiliate links and codes on this site, at no extra cost to you. Links that pay us are marked "(paid link)".',
  },
  {
    title: "Research use only.",
    body: "Products listed are sold by third-party vendors for laboratory research use only. They are not for human or animal use. This site is for adults 18 and over.",
  },
  {
    title: "We don't sell products.",
    body: "Discounts Peptides does not make, sell, ship or test any product. Each vendor is responsible for its own products, claims, certificates, shipping, refunds and customer service.",
  },
  {
    title: "Prices and codes change.",
    body: "Prices, codes and offers come from vendors and can change, expire or be wrong. Check the vendor's own site before you buy.",
  },
  {
    title: "A listing is not an endorsement.",
    body: "Being listed or linked here does not mean we recommend or vouch for a vendor or product.",
  },
  {
    title: "Other websites.",
    body: "Links take you to third-party websites with their own terms and privacy policies, which we don't control.",
  },
  {
    title: "Use at your own risk.",
    body: "You use this site and any vendor's products at your own risk. To the extent the law allows, Discounts Peptides is not liable for any loss arising from your use of this site or from any vendor's products or services.",
  },
];

export interface DefaultRedirect {
  source_path: string;
  destination: string;
  status_code: 301 | 302 | 307 | 308;
}

/** Formerly in next.config.ts. Used by proxy.ts until the CMS list loads. */
export const DEFAULT_REDIRECTS: DefaultRedirect[] = [
  { source_path: "/index.html", destination: "/", status_code: 308 },
  { source_path: "/about.html", destination: "/about", status_code: 308 },
  { source_path: "/suppliers.html", destination: "/suppliers", status_code: 308 },
  { source_path: "/privacy.html", destination: "/privacy", status_code: 308 },
  { source_path: "/methodology", destination: "/about", status_code: 308 },
  { source_path: "/methodology.html", destination: "/about", status_code: 308 },
  { source_path: "/calculator", destination: "/", status_code: 308 },
  { source_path: "/calculator.html", destination: "/", status_code: 308 },
  { source_path: "/testing", destination: "https://peptidehealthdigest.vercel.app/", status_code: 308 },
  { source_path: "/testing.html", destination: "https://peptidehealthdigest.vercel.app/", status_code: 308 },
  { source_path: "/research", destination: "https://peptidehealthdigest.vercel.app/", status_code: 308 },
  { source_path: "/research.html", destination: "https://peptidehealthdigest.vercel.app/", status_code: 308 },
];

/** Labels for the copy blocks marked in templates/*.html (<!--cms:key-->). */
export const COPY_BLOCKS: { key: string; label: string; page: string; format: "html" | "text" | "json" }[] = [
  { key: "strip.home", label: "Top strip", page: "Home & compound pages", format: "html" },
  { key: "home.hero-title", label: "Hero title", page: "Home & compound pages", format: "html" },
  { key: "home.hero-lede", label: "Hero text", page: "Home & compound pages", format: "html" },
  { key: "home.disclosures", label: "Footer disclosures", page: "Home & compound pages", format: "html" },
  { key: "contact.home-intro", label: "Contact block intro", page: "Home & compound pages", format: "html" },
  { key: "contact.vendor-note", label: "Contact block vendor note", page: "Home & compound pages", format: "html" },
  { key: "contact.email", label: "Contact email address", page: "Home, About", format: "text" },
  { key: "strip.about", label: "Top strip", page: "About", format: "html" },
  { key: "about.hero", label: "Hero title & text", page: "About", format: "html" },
  { key: "about.steps", label: "How it works (3 steps)", page: "About", format: "html" },
  { key: "about.values", label: "Our values & what we do not claim", page: "About", format: "html" },
  { key: "about.contact-intro", label: "Contact heading & text", page: "About", format: "html" },
  { key: "strip.privacy", label: "Top strip", page: "Privacy", format: "html" },
  { key: "privacy.hero-lede", label: "Hero text (last updated)", page: "Privacy", format: "html" },
  { key: "privacy.body", label: "Privacy policy body", page: "Privacy", format: "html" },
  { key: "strip.suppliers", label: "Top strip", page: "Suppliers", format: "html" },
  { key: "suppliers.hero", label: "Hero title & text", page: "Suppliers", format: "html" },
  { key: "strip.guide", label: "Top strip", page: "Origin & COA guide", format: "html" },
  { key: "guide.hero", label: "Hero title & text", page: "Origin & COA guide", format: "html" },
  { key: "disclaimers", label: "Site-wide disclaimers (7 items)", page: "Every page", format: "json" },
];

