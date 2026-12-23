import "server-only";
import { extractLegacyPage, getJsonAudit, type ExtractedPage } from "@/lib/legacy-page";
import type { PageData, SiteCopyRow } from "./build";
import { getCmsCatalog, getCopyBlocks } from "./site-data";
import { engagementEnabled } from "@/lib/engagement/server";

type DataConst = "DATA" | "VENDOR_CONFIG" | "CATEGORIES" | "PHD_DESCRIPTIONS";

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Replaces each <!--cms:key-->…<!--/cms:key--> region with its copy block (or keeps the built-in text). */
export function applyCopy(html: string, copy: Record<string, SiteCopyRow>): string {
  let out = html.replace(/<!--cms:([a-z0-9.-]+)-->([\s\S]*?)<!--\/cms:\1-->/g, (_m, key: string, inner: string) => {
    const row = copy[key];
    if (!row || !row.enabled || row.format === "json") return inner;
    if (row.format === "text") return escapeHtml(row.content.trim());
    return row.content; // sanitized when saved in the admin
  });
  const email = copy["contact.email"]?.content?.trim();
  if (email && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) {
    out = out.replace(/href="mailto:[^"]*"(\s+data-cms-email)/g, (_m, attr: string) => `href="mailto:${escapeHtml(email)}"${attr}`);
  }
  return out;
}

/** Swaps the page's built-in data constants for the Supabase versions. */
function applyData(script: string, cms: PageData): string {
  const values: Record<DataConst, unknown> = {
    DATA: cms.DATA,
    VENDOR_CONFIG: cms.VENDOR_CONFIG,
    CATEGORIES: cms.CATEGORIES,
    PHD_DESCRIPTIONS: cms.PHD_DESCRIPTIONS,
  };
  return script.replace(
    /^const (DATA|VENDOR_CONFIG|CATEGORIES|PHD_DESCRIPTIONS) = .*;[ \t]*$/gm,
    (_m, name: DataConst) => `const ${name} = ${JSON.stringify(values[name])};`
  );
}

/**
 * A legacy template page with CMS content applied: copy blocks always (when
 * any are stored), catalog data when Supabase is serving it. With Supabase off
 * or unreachable the page is exactly the built-in template.
 */
export async function getLegacyPage(templateName: string): Promise<ExtractedPage & { source: "supabase" | "json" }> {
  const base = extractLegacyPage(templateName);
  const [cms, copy] = await Promise.all([getCmsCatalog(), getCopyBlocks()]);
  const bodyHtml = Object.keys(copy).length ? applyCopy(base.bodyHtml, copy) : base.bodyHtml;
  // Tells the page whether sign-ups, reviews and click counts can be stored.
  const features = `window.DP_FEATURES = ${JSON.stringify({ engagement: engagementEnabled() })};\n`;
  if (!cms) {
    const [first, ...rest] = base.inlineScripts;
    return { ...base, bodyHtml, inlineScripts: [features + (first ?? ""), ...rest], source: "json" };
  }

  const audit = { _meta: getJsonAudit()._meta, vendors: cms.AUDIT_VENDORS };
  const flags = {
    source: "supabase",
    lastChecked: cms.lastChecked,
    saleVendors: cms.SALE_VENDORS,
    vendorSales: cms.VENDOR_SALES,
  };
  const [, shared, ...pageScripts] = base.inlineScripts;
  return {
    ...base,
    bodyHtml,
    inlineScripts: [
      `${features}window.DP_CMS = ${JSON.stringify(flags)};\nwindow.DP_AUDIT = ${JSON.stringify(audit)};`,
      shared,
      ...pageScripts.map((s) => applyData(s, cms)),
    ],
    source: "supabase",
  };
}
