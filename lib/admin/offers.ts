import "server-only";
import { z } from "zod";
import { CMS_TAGS } from "@/lib/cms/tags";
import { serviceClient } from "@/lib/supabase/service";
import type { AdminUser } from "./auth";
import { writeAudit } from "./audit";
import { parseCsv } from "./csv";
import { dbMessage } from "./records";
import { revalidateCms } from "./revalidate";

export interface OfferRecord {
  id: string;
  compound_id: string;
  vendor_id: string;
  format: string;
  size_label: string;
  amount_mg: number | null;
  price: number;
  compare_at_price: number | null;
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

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const httpUrl = z.url({ protocol: /^https?$/ });

/** "10mg" → 10, "500mcg" → 0.5, "2 g" → 2000; anything else → null. */
export function mgFromSize(size: string): number | null {
  const m = String(size).trim().match(/^(\d+(?:\.\d+)?)\s*(mg|mcg|µg|ug|g|iu)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  if (unit === "mg") return n;
  if (unit === "g") return n * 1000;
  if (unit === "iu") return null;
  return n / 1000;
}

export const offerInput = z
  .object({
    vendor_id: z.uuid("Pick a vendor."),
    format: z.string().trim().min(1, "Format is required.").max(60),
    size_label: z.string().trim().min(1, "Size is required.").max(60),
    amount_mg: z.preprocess(num, z.number().positive("Must be above 0.").max(1_000_000).nullable()),
    price: z.preprocess(num, z.number({ error: "Enter a price." }).positive("Price must be above 0.").max(1_000_000)),
    compare_at_price: z.preprocess(num, z.number().positive().max(1_000_000).nullable()),
    product_url: z.preprocess((v) => (v === "" || v == null ? null : String(v).trim()), httpUrl.nullable()),
    promo_code: z.preprocess((v) => (v === "" || v == null ? null : String(v).trim()), z.string().max(60).nullable()),
    no_code: z.boolean().default(false),
    is_live: z.boolean().default(false),
    visible: z.boolean().default(true),
  })
  .refine((o) => o.compare_at_price == null || o.compare_at_price > o.price, {
    message: "The \"was\" price must be higher than the price.",
    path: ["compare_at_price"],
  });

export type OfferInput = z.infer<typeof offerInput>;

function firstError(err: z.ZodError): string {
  const i = err.issues[0];
  return i ? `${i.path.join(".") || "row"}: ${i.message}` : "Invalid row.";
}

async function vendorCurrencies(): Promise<Map<string, { name: string; currency: string }>> {
  const { data } = await serviceClient().from("vendors").select("id,name,currency");
  return new Map((data || []).map((v) => [v.id as string, { name: v.name as string, currency: v.currency as string }]));
}

async function ensureFormats(compoundId: string, formats: string[]): Promise<void> {
  const db = serviceClient();
  const { data } = await db.from("compounds").select("formats").eq("id", compoundId).maybeSingle();
  const have = new Set<string>((data?.formats as string[]) || []);
  const missing = formats.filter((f) => !have.has(f));
  if (missing.length) await db.from("compounds").update({ formats: [...have, ...missing].sort() }).eq("id", compoundId);
}

/** Adds offers to one compound. All rows are checked first; nothing is saved if any row is wrong. */
export async function addOffers(compoundId: string, rows: unknown[], admin: AdminUser): Promise<{ added: number; errors: string[] }> {
  const db = serviceClient();
  if (!z.uuid().safeParse(compoundId).success) throw new Error("Unknown compound.");
  const { data: compound } = await db.from("compounds").select("id,name,slug").eq("id", compoundId).maybeSingle();
  if (!compound) throw new Error("That compound no longer exists.");
  const vendors = await vendorCurrencies();
  const errors: string[] = [];
  const inserts: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  rows.forEach((raw, i) => {
    const parsed = offerInput.safeParse(raw);
    if (!parsed.success) return void errors.push(`Row ${i + 1}: ${firstError(parsed.error)}`);
    const o = parsed.data;
    const vendor = vendors.get(o.vendor_id);
    if (!vendor) return void errors.push(`Row ${i + 1}: unknown vendor.`);
    const key = `${o.vendor_id}|${o.format}|${o.size_label}`;
    if (seen.has(key)) return void errors.push(`Row ${i + 1}: ${vendor.name} ${o.format} ${o.size_label} is listed twice.`);
    seen.add(key);
    inserts.push({
      ...o,
      amount_mg: o.amount_mg ?? mgFromSize(o.size_label),
      compound_id: compoundId,
      currency: vendor.currency,
      last_checked_at: new Date().toISOString(),
    });
  });
  if (!inserts.length && !errors.length) errors.push("Add at least one row with a vendor and a price.");
  if (errors.length) return { added: 0, errors };

  const { data, error } = await db.from("offers").insert(inserts).select("*");
  if (error) {
    const msg = error.code === "23505" ? "One of these vendors already has an offer for that format and size. Edit it in the table instead." : dbMessage(error);
    return { added: 0, errors: [msg] };
  }
  await ensureFormats(compoundId, [...new Set(inserts.map((r) => String(r.format)))]);
  await writeAudit(admin, {
    action: "create",
    entity: "offers",
    entityId: compoundId,
    summary: `Added ${data!.length} offer(s) to ${compound.name}: ${data!.map((r) => `${vendors.get(r.vendor_id)?.name} ${r.size_label} ${r.price}`).join("; ")}`,
    after: data,
  });
  revalidateCms([CMS_TAGS.catalog], [`/peptides/${compound.slug}`]);
  return { added: data!.length, errors: [] };
}

export const offerPatch = z.object({
  id: z.uuid(),
  values: offerInput,
  markChecked: z.boolean().optional(),
});

/** Saves edited offer rows. A changed price, or "checked", sets the last-checked time to now. */
export async function updateOffers(patches: unknown[], admin: AdminUser): Promise<{ saved: number; errors: string[] }> {
  const db = serviceClient();
  const vendors = await vendorCurrencies();
  const errors: string[] = [];
  let saved = 0;
  const slugs = new Set<string>();
  for (const [i, raw] of patches.entries()) {
    const parsed = offerPatch.safeParse(raw);
    if (!parsed.success) {
      errors.push(`Row ${i + 1}: ${firstError(parsed.error)}`);
      continue;
    }
    const { id, values, markChecked } = parsed.data;
    const { data: before } = await db.from("offers").select("*").eq("id", id).maybeSingle();
    if (!before) {
      errors.push(`Row ${i + 1}: this offer was deleted.`);
      continue;
    }
    const vendor = vendors.get(values.vendor_id);
    if (!vendor) {
      errors.push(`Row ${i + 1}: unknown vendor.`);
      continue;
    }
    const update: Record<string, unknown> = { ...values, currency: vendor.currency };
    if (update.amount_mg == null) update.amount_mg = mgFromSize(values.size_label);
    if (markChecked || Number(before.price) !== values.price) {
      update.last_checked_at = new Date().toISOString();
      update.last_check_error = null;
    }
    const { data: after, error } = await db.from("offers").update(update).eq("id", id).select("*, compounds(slug,name)").single();
    if (error) {
      errors.push(`Row ${i + 1}: ${error.code === "23505" ? "that vendor already has an offer for this format and size." : dbMessage(error)}`);
      continue;
    }
    saved++;
    const compound = (after as { compounds?: { slug: string; name: string } }).compounds;
    if (compound) slugs.add(compound.slug);
    await ensureFormats(String(before.compound_id), [values.format]);
    const changed = Object.keys(update).filter((k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify(update[k]));
    await writeAudit(admin, {
      action: "update",
      entity: "offers",
      entityId: id,
      summary: `Updated ${vendor.name} ${values.format} ${values.size_label}${compound ? ` (${compound.name})` : ""}: ${changed.join(", ") || "no changes"}`,
      before,
      after: { ...after, compounds: undefined },
    });
  }
  if (saved) revalidateCms([CMS_TAGS.catalog], [...slugs].map((s) => `/peptides/${s}`));
  return { saved, errors };
}

export async function deleteOffers(ids: unknown[], admin: AdminUser): Promise<number> {
  const list = z.array(z.uuid()).max(500).parse(ids);
  if (!list.length) return 0;
  const db = serviceClient();
  const { data: before } = await db.from("offers").select("*, compounds(slug,name), vendors(name)").in("id", list);
  const { error } = await db.from("offers").delete().in("id", list);
  if (error) throw new Error(dbMessage(error));
  type Joined = OfferRecord & { compounds?: { slug: string; name: string }; vendors?: { name: string } };
  const rows = (before || []) as Joined[];
  await writeAudit(admin, {
    action: "delete",
    entity: "offers",
    summary: `Deleted ${rows.length} offer(s): ${rows.map((r) => `${r.vendors?.name} ${r.compounds?.name} ${r.size_label}`).join("; ").slice(0, 400)}`,
    before: rows,
  });
  revalidateCms([CMS_TAGS.catalog], [...new Set(rows.map((r) => r.compounds?.slug).filter(Boolean))].map((s) => `/peptides/${s}`));
  return rows.length;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------
export const OFFER_CSV_COLUMNS = [
  "id", "compound", "vendor", "format", "size", "amount_mg", "price", "compare_at_price", "currency",
  "product_url", "promo_code", "no_code", "is_live", "visible", "last_checked_at", "last_check_error", "delete",
];

const truthy = (v: string | undefined) => /^(1|y|yes|true|x)$/i.test(String(v || "").trim());
const unformula = (v: string | undefined) => String(v ?? "").replace(/^'(?=[=+\-@])/, "");

export interface CsvImportResult {
  dryRun: boolean;
  rows: number;
  added: number;
  updated: number;
  deleted: number;
  unchanged: number;
  errors: string[];
}

/**
 * Imports offers from CSV. Rows match on id, or else on compound + vendor +
 * format + size. Blank cells keep the stored value; delete=yes removes the
 * offer. With dryRun nothing is written.
 */
export async function importOffersCsv(text: string, dryRun: boolean, admin: AdminUser): Promise<CsvImportResult> {
  const db = serviceClient();
  const records = parseCsv(text);
  const result: CsvImportResult = { dryRun, rows: records.length, added: 0, updated: 0, deleted: 0, unchanged: 0, errors: [] };
  if (!records.length) {
    result.errors.push("The file has no rows (the first line must be the column names).");
    return result;
  }
  if (records.length > 5000) {
    result.errors.push("Import up to 5,000 rows at a time.");
    return result;
  }
  const [{ data: compounds }, { data: vendors }] = await Promise.all([
    db.from("compounds").select("id,name,slug"),
    db.from("vendors").select("id,name,slug,currency"),
  ]);
  const byKey = <T extends { id: string; name: string; slug: string }>(list: T[] | null) => {
    const m = new Map<string, T>();
    for (const r of list || []) {
      m.set(r.name.toLowerCase(), r);
      m.set(r.slug, r);
    }
    return m;
  };
  const compoundMap = byKey(compounds as { id: string; name: string; slug: string }[]);
  const vendorMap = byKey(vendors as { id: string; name: string; slug: string; currency: string }[]);

  const existing: OfferRecord[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await db.from("offers").select("*").order("id").range(from, from + 999);
    existing.push(...((data || []) as OfferRecord[]));
    if (!data || data.length < 1000) break;
  }
  const byId = new Map(existing.map((o) => [o.id, o]));
  const byNatural = new Map(existing.map((o) => [`${o.compound_id}|${o.vendor_id}|${o.format}|${o.size_label}`, o]));

  const inserts: Record<string, unknown>[] = [];
  const updates: { id: string; before: OfferRecord; values: Record<string, unknown> }[] = [];
  const deletes: OfferRecord[] = [];
  const now = new Date().toISOString();

  records.forEach((r, i) => {
    const line = i + 2;
    const err = (m: string) => void result.errors.push(`Line ${line}: ${m}`);
    const get = (k: string) => unformula(r[k]).trim();
    let match: OfferRecord | undefined;
    if (get("id")) {
      match = byId.get(get("id"));
      if (!match) return err("no offer has that id.");
    }
    const compound = get("compound") ? compoundMap.get(get("compound").toLowerCase()) : undefined;
    const vendor = get("vendor") ? vendorMap.get(get("vendor").toLowerCase()) : undefined;
    if (get("compound") && !compound) return err(`unknown compound "${get("compound")}".`);
    if (get("vendor") && !vendor) return err(`unknown vendor "${get("vendor")}".`);
    if (!match) {
      if (!compound || !vendor || !get("format") || !get("size")) return err("give an id, or compound + vendor + format + size.");
      match = byNatural.get(`${compound.id}|${vendor.id}|${get("format")}|${get("size")}`);
    }
    if (truthy(r.delete)) {
      if (!match) return err("nothing to delete (no matching offer).");
      deletes.push(match);
      return;
    }
    // Blank cell: keep the stored value. "-": clear it.
    const pick = (k: string, fallback: unknown) => (get(k) === "" ? fallback : get(k) === "-" ? null : get(k));
    const bool = (k: string, fallback: boolean) => (get(k) === "" ? fallback : truthy(get(k)));
    const candidate = {
      vendor_id: vendor?.id ?? match?.vendor_id,
      format: pick("format", match?.format),
      size_label: pick("size", match?.size_label),
      amount_mg: pick("amount_mg", match?.amount_mg ?? null),
      price: pick("price", match?.price),
      compare_at_price: pick("compare_at_price", match?.compare_at_price ?? null),
      product_url: pick("product_url", match?.product_url ?? null),
      promo_code: pick("promo_code", match?.promo_code ?? null),
      no_code: bool("no_code", match?.no_code ?? false),
      is_live: bool("is_live", match?.is_live ?? false),
      visible: bool("visible", match?.visible ?? true),
    };
    const parsed = offerInput.safeParse(candidate);
    if (!parsed.success) return err(firstError(parsed.error));
    const v = parsed.data;
    const currency = (vendor ?? (vendors || []).find((x) => x.id === v.vendor_id))?.currency || "USD";
    if (get("currency") && get("currency").toUpperCase() !== currency) return err(`${get("currency")} doesn't match the vendor's currency (${currency}).`);
    const checked = get("last_checked_at");
    if (checked && Number.isNaN(Date.parse(checked))) return err("last_checked_at isn't a date.");
    const values: Record<string, unknown> = { ...v, amount_mg: v.amount_mg ?? mgFromSize(v.size_label), currency };
    if (checked) values.last_checked_at = new Date(checked).toISOString();
    if (get("last_check_error")) values.last_check_error = get("last_check_error") === "-" ? null : get("last_check_error");

    if (match) {
      if (!checked && Number(match.price) !== v.price) {
        values.last_checked_at = now;
        values.last_check_error = null;
      }
      const stored = match as unknown as Record<string, unknown>;
      const same = (k: string) => {
        const a = stored[k];
        const b = values[k];
        if (k === "price" || k === "compare_at_price" || k === "amount_mg") return num(a) === num(b);
        if (k === "last_checked_at") return a && b ? Date.parse(String(a)) === Date.parse(String(b)) : (a ?? null) === (b ?? null);
        return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
      };
      const changed = Object.keys(values).some((k) => !same(k));
      if (!changed) result.unchanged++;
      else updates.push({ id: match.id, before: match, values });
    } else {
      if (!compound) return err("new offers need a compound.");
      inserts.push({ ...values, compound_id: compound.id, last_checked_at: values.last_checked_at ?? now });
      byNatural.set(`${compound.id}|${v.vendor_id}|${v.format}|${v.size_label}`, { id: "(new)" } as OfferRecord);
    }
  });

  result.added = inserts.length;
  result.updated = updates.length;
  result.deleted = deletes.length;
  if (dryRun || result.errors.length) {
    if (result.errors.length && !dryRun) result.errors.unshift("Nothing was imported. Fix these lines and try again:");
    return result;
  }

  for (let i = 0; i < inserts.length; i += 500) {
    const { error } = await db.from("offers").insert(inserts.slice(i, i + 500));
    if (error) throw new Error(dbMessage(error));
  }
  for (const u of updates) {
    const { error } = await db.from("offers").update(u.values).eq("id", u.id);
    if (error) throw new Error(dbMessage(error));
  }
  if (deletes.length) {
    const { error } = await db.from("offers").delete().in("id", deletes.map((d) => d.id));
    if (error) throw new Error(dbMessage(error));
  }
  await writeAudit(admin, {
    action: "import",
    entity: "offers",
    summary: `CSV import: ${result.added} added, ${result.updated} updated, ${result.deleted} deleted, ${result.unchanged} unchanged`,
    before: { updated: updates.map((u) => u.before), deleted: deletes },
    after: { added: inserts, updated: updates.map((u) => ({ id: u.id, ...u.values })) },
  });
  revalidateCms([CMS_TAGS.catalog], []);
  return result;
}
