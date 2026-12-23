/**
 * The admin's editable record types. Plain data: the server validates against
 * it and the client renders forms from it.
 */

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "checkbox"
  | "select"
  | "ref"
  | "date"
  | "datetime"
  | "list"
  | "json"
  | "url"
  | "image";

export interface FieldDef {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  help?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  ref?: "categories" | "vendors" | "compounds";
  /** Only owners may change it (editors see it read-only). */
  ownerOnly?: boolean;
  /** Filled in by the server (shown read-only). */
  readOnly?: boolean;
  step?: string;
  group?: string;
  rows?: number;
}

export interface EntityDef {
  key: EntityKey;
  table: string;
  label: string;
  singular: string;
  titleField: string;
  orderBy: { column: string; ascending: boolean }[];
  search: string[];
  listColumns: { name: string; label: string; type?: "bool" | "ref" | "date" | "text" | "money" }[];
  fields: FieldDef[];
  intro?: string;
}

export type EntityKey = "categories" | "compounds" | "vendors" | "sales" | "seo" | "redirects";

const yesNo = [
  { value: "", label: "Not stated" },
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "NZD"];

export const ENTITIES: Record<EntityKey, EntityDef> = {
  categories: {
    key: "categories",
    table: "categories",
    label: "Categories",
    singular: "category",
    titleField: "name",
    orderBy: [{ column: "sort_order", ascending: true }, { column: "name", ascending: true }],
    search: ["name"],
    listColumns: [
      { name: "name", label: "Name" },
      { name: "sort_order", label: "Order" },
      { name: "visible", label: "Visible", type: "bool" },
    ],
    intro: "Category filters on the price list. A compound's category is set on the compound.",
    fields: [
      { name: "name", label: "Name", type: "text", required: true },
      { name: "slug", label: "Slug", type: "text", readOnly: true, help: "Made from the name." },
      { name: "description", label: "Description", type: "textarea", rows: 3, help: "Shown under the category filter." },
      { name: "sort_order", label: "Order", type: "number", step: "1" },
      { name: "visible", label: "Visible on the site", type: "checkbox" },
    ],
  },
  compounds: {
    key: "compounds",
    table: "compounds",
    label: "Compounds",
    singular: "compound",
    titleField: "name",
    orderBy: [{ column: "name", ascending: true }],
    search: ["name", "slug"],
    listColumns: [
      { name: "name", label: "Name" },
      { name: "category_id", label: "Category", type: "ref" },
      { name: "is_excluded", label: "Excluded", type: "bool" },
      { name: "visible", label: "Visible", type: "bool" },
    ],
    intro: "Each compound has its own page at /peptides/<slug>. Prices are the offers on the compound's page here.",
    fields: [
      { name: "name", label: "Name", type: "text", required: true, help: "Renaming changes the page address; a redirect from the old address is added." },
      { name: "slug", label: "Page slug", type: "text", readOnly: true, help: "Made from the name (the price list needs the two to match)." },
      { name: "category_id", label: "Category", type: "ref", ref: "categories" },
      { name: "formats", label: "Formats", type: "list", placeholder: "Vial, Capsule", help: "Comma-separated. Offers use one of these." },
      { name: "description", label: "Short description", type: "textarea", rows: 4, help: "Shown with the Peptide Health Digest link (needs a PHD slug)." },
      { name: "phd_slug", label: "Peptide Health Digest slug", type: "text", placeholder: "bpc-157", help: "peptidehealthdigest.vercel.app/peptides/<slug>" },
      { name: "verification_notes", label: "Verification notes (internal)", type: "textarea", rows: 3, help: "Not shown on the site." },
      { name: "is_excluded", label: "Excluded (named in the list of compounds we don't compare)", type: "checkbox" },
      { name: "sort_order", label: "Order", type: "number", step: "1" },
      { name: "visible", label: "Visible on the site", type: "checkbox" },
    ],
  },
  vendors: {
    key: "vendors",
    table: "vendors",
    label: "Vendors",
    singular: "vendor",
    titleField: "name",
    orderBy: [{ column: "name", ascending: true }],
    search: ["name", "slug", "site_url"],
    listColumns: [
      { name: "name", label: "Name" },
      { name: "origin", label: "Origin" },
      { name: "currency", label: "Currency" },
      { name: "affiliate_status", label: "Affiliate" },
      { name: "allow_sales", label: "Sales", type: "bool" },
      { name: "visible", label: "Visible", type: "bool" },
    ],
    fields: [
      { group: "Basics", name: "name", label: "Name", type: "text", required: true, help: "Shown on every price row." },
      { group: "Basics", name: "slug", label: "Slug", type: "text", readOnly: true },
      { group: "Basics", name: "site_url", label: "Website", type: "url" },
      { group: "Basics", name: "logo_url", label: "Logo", type: "image", help: "PNG, JPG, WebP, GIF or AVIF, up to 5 MB." },
      { group: "Basics", name: "visible", label: "Visible on the site", type: "checkbox" },
      { group: "Basics", name: "sort_order", label: "Order", type: "number", step: "1" },

      { group: "Affiliate & code (owners only)", name: "affiliate_status", label: "Affiliate status", type: "select", ownerOnly: true, required: true,
        options: ["approved", "not_applied", "pending", "no_program", "declined"].map((v) => ({ value: v, label: v.replace("_", " ") })) },
      { group: "Affiliate & code (owners only)", name: "tracking_type", label: "Tracking", type: "select", ownerOnly: true,
        options: [{ value: "", label: "None" }, { value: "link", label: "Link" }, { value: "link_plus_code", label: "Link + code" }] },
      { group: "Affiliate & code (owners only)", name: "affiliate_link_base", label: "Affiliate link", type: "url", ownerOnly: true },
      { group: "Affiliate & code (owners only)", name: "affiliate_link_style", label: "Link style", type: "select", ownerOnly: true,
        options: [{ value: "", label: "Normal" }, { value: "base", label: "Always use the link as-is" }] },
      { group: "Affiliate & code (owners only)", name: "affiliate_path_suffix", label: "Referral path suffix", type: "text", ownerOnly: true, placeholder: "ref/CODE/" },
      { group: "Affiliate & code (owners only)", name: "partner_label", label: "Partner label", type: "text", ownerOnly: true },
      { group: "Affiliate & code (owners only)", name: "promo_code", label: "Our code", type: "text", ownerOnly: true },
      { group: "Affiliate & code (owners only)", name: "code_discount_pct", label: "Code discount %", type: "number", step: "0.01", ownerOnly: true },
      { group: "Affiliate & code (owners only)", name: "code_disclosure", label: "Code disclosure", type: "textarea", rows: 2, ownerOnly: true },

      { group: "Prices & sales", name: "currency", label: "Currency", type: "select", required: true,
        options: CURRENCIES.map((c) => ({ value: c, label: c })), help: "Changing it updates all of this vendor's offers." },
      { group: "Prices & sales", name: "allow_sales", label: "Allow sale prices and sales banners (vendor confirmed tracking and commission)", type: "checkbox" },

      { group: "Shipping & payment", name: "ships_to", label: "Ships to (codes)", type: "text", placeholder: "EU,CH,GB" },
      { group: "Shipping & payment", name: "ships_to_label", label: "Ships to (label)", type: "text" },
      { group: "Shipping & payment", name: "shipping_info", label: "Shipping", type: "textarea", rows: 3 },
      { group: "Shipping & payment", name: "payment_methods", label: "Payment methods", type: "list", placeholder: "Card, Zelle, Crypto" },
      { group: "Shipping & payment", name: "payment_note", label: "Payment note", type: "textarea", rows: 2 },
      { group: "Shipping & payment", name: "shipping_payment_researched", label: "Shipping & payment checked on", type: "date" },
      { group: "Shipping & payment", name: "extra_links", label: "Extra links (JSON)", type: "json", rows: 3, placeholder: '[{"label": "Shipping policy", "url": "https://..."}]' },

      { group: "Origin & COA", name: "origin", label: "Origin badge", type: "select", required: true,
        options: [
          { value: "us", label: "US-Made" },
          { value: "cn_us", label: "CN API · US Vial" },
          { value: "cn", label: "CN-Made" },
          { value: "eu", label: "EU-Made" },
          { value: "pending", label: "Pending" },
        ] },
      { group: "Origin & COA", name: "coa_status", label: "COA status", type: "select", required: true,
        options: ["verified", "listed", "vendor", "on_request", "pending"].map((v) => ({ value: v, label: v.replace("_", " ") })) },
      { group: "Origin & COA", name: "coa_labs", label: "Testing labs", type: "list" },
      { group: "Origin & COA", name: "purity_min", label: "Purity min %", type: "number", step: "0.01" },
      { group: "Origin & COA", name: "purity_max", label: "Purity max %", type: "number", step: "0.01" },
      { group: "Origin & COA", name: "purity_basis", label: "Purity basis", type: "select",
        options: [{ value: "", label: "—" }, { value: "range", label: "Range" }, { value: "avg", label: "Average" }, { value: "floor", label: "Floor" }] },
      { group: "Origin & COA", name: "coa_count", label: "COA count", type: "number", step: "1" },
      { group: "Origin & COA", name: "coa_count_label", label: "COA count label", type: "text", placeholder: "31 dossiers" },
      { group: "Origin & COA", name: "audit_notes", label: "Audit notes (shown to visitors)", type: "textarea", rows: 3 },

      { group: "Advanced", name: "config_extra", label: "Other settings (JSON)", type: "json", rows: 3, help: "Extra keys passed to the page as-is." },
    ],
  },
  sales: {
    key: "sales",
    table: "sales_banners",
    label: "Sales banners",
    singular: "sale",
    titleField: "gives",
    orderBy: [{ column: "ends_at", ascending: false }],
    search: ["gives", "code"],
    listColumns: [
      { name: "vendor_id", label: "Vendor", type: "ref" },
      { name: "gives", label: "Offer" },
      { name: "code", label: "Code" },
      { name: "ends_at", label: "Ends", type: "date" },
      { name: "visible", label: "Visible", type: "bool" },
    ],
    intro: "Vendor-run sales shown in the Sales strip and on supplier cards. Shown only for vendors with \"Allow sales\" on, and only while verified within the last 7 days.",
    fields: [
      { name: "vendor_id", label: "Vendor", type: "ref", ref: "vendors", required: true },
      { name: "gives", label: "What the sale gives", type: "text", required: true, placeholder: "20% off sitewide" },
      { name: "code", label: "Sale code", type: "text", help: "Leave empty for automatic discounts." },
      { name: "combines_with_our_code", label: "Combines with our code", type: "select", options: yesNo },
      { name: "exclusions", label: "Exclusions", type: "textarea", rows: 2 },
      { name: "starts_at", label: "Starts (UTC)", type: "datetime" },
      { name: "ends_at", label: "Ends (UTC)", type: "datetime" },
      { name: "source", label: "Source", type: "text", placeholder: "Vendor email, 2026-12-01" },
      { name: "verified_on", label: "Verified on", type: "date", help: "Sales unverified for over 7 days are hidden on the site." },
      { name: "sort_order", label: "Order", type: "number", step: "1" },
      { name: "visible", label: "Visible on the site", type: "checkbox" },
    ],
  },
  seo: {
    key: "seo",
    table: "seo_pages",
    label: "SEO",
    singular: "SEO entry",
    titleField: "path",
    orderBy: [{ column: "path", ascending: true }],
    search: ["path", "title"],
    listColumns: [
      { name: "path", label: "Page" },
      { name: "title", label: "Title" },
      { name: "noindex", label: "Noindex", type: "bool" },
    ],
    intro: "Overrides the title, description and sharing image of one page. Empty fields keep the page's built-in values.",
    fields: [
      { name: "path", label: "Page path", type: "text", required: true, placeholder: "/peptides/bpc-157" },
      { name: "title", label: "Title", type: "text", help: "About 60 characters." },
      { name: "description", label: "Description", type: "textarea", rows: 3, help: "About 150 characters." },
      { name: "og_title", label: "Sharing title", type: "text" },
      { name: "og_description", label: "Sharing description", type: "textarea", rows: 2 },
      { name: "og_image", label: "Sharing image", type: "image" },
      { name: "canonical", label: "Canonical URL", type: "url" },
      { name: "noindex", label: "Hide from search engines (noindex)", type: "checkbox" },
    ],
  },
  redirects: {
    key: "redirects",
    table: "redirects",
    label: "Redirects",
    singular: "redirect",
    titleField: "source_path",
    orderBy: [{ column: "source_path", ascending: true }],
    search: ["source_path", "destination", "note"],
    listColumns: [
      { name: "source_path", label: "From" },
      { name: "destination", label: "To" },
      { name: "status_code", label: "Code" },
      { name: "enabled", label: "On", type: "bool" },
    ],
    intro: "Sends an old address to a new one. Changes reach every server within about a minute.",
    fields: [
      { name: "source_path", label: "From (path)", type: "text", required: true, placeholder: "/old-page" },
      { name: "destination", label: "To (path or full URL)", type: "text", required: true, placeholder: "/new-page" },
      { name: "status_code", label: "Type", type: "select", required: true,
        options: [
          { value: "308", label: "308 Permanent" },
          { value: "301", label: "301 Permanent (legacy)" },
          { value: "307", label: "307 Temporary" },
          { value: "302", label: "302 Temporary (legacy)" },
        ] },
      { name: "enabled", label: "On", type: "checkbox" },
      { name: "note", label: "Note", type: "text" },
    ],
  },
};

export function isEntityKey(v: string): v is EntityKey {
  return Object.prototype.hasOwnProperty.call(ENTITIES, v);
}

/** Paths that can't be redirected (they're the site's own pages or system routes). */
export const RESERVED_PATHS = ["/", "/about", "/suppliers", "/privacy", "/origin-coa-guide", "/categories", "/admin-reviews"];
export const RESERVED_PREFIXES = ["/api/", "/auth/", "/_next/", "/cms-studio"];
