import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { AuditEntry, CatalogItem, VendorConfig } from "@/lib/cms/build";
import { getCmsCatalog } from "@/lib/cms/site-data";
import { getJsonAudit } from "@/lib/legacy-page";

export interface GuideCatalog {
  items: CatalogItem[];
  vendors: Record<string, VendorConfig>;
  categories: Record<string, { desc: string; peptides: string[] }>;
  audit: Record<string, AuditEntry>;
}

let fromJson: GuideCatalog | null = null;

/** What the home page shows while Supabase is off: the data built into templates/index.html. */
function templateCatalog(): GuideCatalog {
  if (fromJson) return fromJson;
  const html = fs.readFileSync(path.join(process.cwd(), "templates", "index.html"), "utf8");
  const constJson = <T,>(name: string): T => {
    const line = html.split("\n").find((l) => l.startsWith(`const ${name} = `));
    if (!line) throw new Error(`templates/index.html: const ${name} not found`);
    return JSON.parse(line.slice(`const ${name} = `.length).replace(/;\s*$/, "")) as T;
  };
  const vendors = Object.fromEntries(
    Object.entries(constJson<Record<string, VendorConfig>>("VENDOR_CONFIG")).filter(([, c]) => !c.hidden)
  );
  fromJson = {
    items: constJson<{ included: CatalogItem[] }>("DATA").included,
    vendors,
    categories: constJson("CATEGORIES"),
    audit: getJsonAudit().vendors as Record<string, AuditEntry>,
  };
  return fromJson;
}

/** The catalogue visitors see: Supabase when it's configured, otherwise the built-in data. */
export async function getGuideCatalog(): Promise<GuideCatalog> {
  const cms = await getCmsCatalog();
  if (cms) return { items: cms.DATA.included, vendors: cms.VENDOR_CONFIG, categories: cms.CATEGORIES, audit: cms.AUDIT_VENDORS };
  return templateCatalog();
}
