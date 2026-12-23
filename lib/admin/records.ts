import "server-only";
import { z } from "zod";
import { slugify } from "@/lib/cms/build";
import { CMS_TAGS, type CmsTag } from "@/lib/cms/tags";
import { adminBase } from "@/lib/supabase/env";
import { serviceClient } from "@/lib/supabase/service";
import type { AdminUser } from "./auth";
import { changedKeys, writeAudit } from "./audit";
import { CURRENCIES, ENTITIES, RESERVED_PATHS, RESERVED_PREFIXES, type EntityDef, type EntityKey, type FieldDef } from "./entities";
import { uploadImage } from "./media";
import { revalidateCms } from "./revalidate";

export type Row = Record<string, unknown>;

export interface FormState {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
}

const uuid = z.uuid();
const httpUrl = z.url({ protocol: /^https?$/ });

export class ValidationError extends Error {
  constructor(public errors: Record<string, string>) {
    super("Please fix the highlighted fields.");
  }
}

/** Readable message for a Postgres / PostgREST error. */
export function dbMessage(error: { code?: string; message?: string; details?: string } | null | undefined): string {
  if (!error) return "Something went wrong.";
  if (error.code === "23505") return "That name or path is already used by another record.";
  if (error.code === "23514") return `A value isn't allowed (${(error.message || "").match(/"([^"]+_check)"/)?.[1] || "check"}).`;
  if (error.code === "23503") return "It refers to a record that doesn't exist, or is still in use.";
  if (error.code === "22P02") return "A value has the wrong format.";
  return error.message || "Something went wrong.";
}

// ---------------------------------------------------------------------------
// Form parsing
// ---------------------------------------------------------------------------
async function parseField(f: FieldDef, fd: FormData, errors: Record<string, string>): Promise<unknown> {
  const raw = fd.get(f.name);
  const str = typeof raw === "string" ? raw.trim() : "";
  const fail = (msg: string) => {
    errors[f.name] = msg;
    return undefined;
  };
  switch (f.type) {
    case "checkbox":
      return raw === "on" || raw === "true";
    case "number": {
      if (!str) return f.required ? fail("Required.") : null;
      const n = Number(str);
      return Number.isFinite(n) ? n : fail("Enter a number.");
    }
    case "select": {
      if (!str) return f.required ? fail("Required.") : null;
      return f.options?.some((o) => o.value === str) ? str : fail("Pick one of the options.");
    }
    case "ref": {
      if (!str) return f.required ? fail("Required.") : null;
      return uuid.safeParse(str).success ? str : fail("Pick one of the options.");
    }
    case "date": {
      if (!str) return f.required ? fail("Required.") : null;
      return /^\d{4}-\d{2}-\d{2}$/.test(str) ? str : fail("Use the date picker (YYYY-MM-DD).");
    }
    case "datetime": {
      if (!str) return f.required ? fail("Required.") : null;
      const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str) ? `${str}:00Z` : str;
      return Number.isNaN(Date.parse(iso)) ? fail("Enter a date and time.") : new Date(iso).toISOString();
    }
    case "list": {
      const items = str.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      if (!items.length && f.required) return fail("Required.");
      return [...new Set(items)];
    }
    case "json": {
      if (!str) return null;
      try {
        return JSON.parse(str);
      } catch {
        return fail("Not valid JSON.");
      }
    }
    case "url": {
      if (!str) return f.required ? fail("Required.") : null;
      return httpUrl.safeParse(str).success ? str : fail("Enter a full http(s) URL.");
    }
    case "image": {
      const file = fd.get(`${f.name}__file`);
      if (file instanceof File && file.size > 0) {
        try {
          return (await uploadImage(file)).url;
        } catch (e) {
          return fail((e as Error).message);
        }
      }
      if (!str) return f.required ? fail("Required.") : null;
      return httpUrl.safeParse(str).success || /^\/[^\s]*$/.test(str) ? str : fail("Enter a full URL or a site path.");
    }
    default: {
      if (!str) return f.required ? fail("Required.") : null;
      const max = f.type === "textarea" ? 20000 : 500;
      return str.length > max ? fail(`Up to ${max} characters.`) : str;
    }
  }
}

/**
 * Reads a record's fields from a form post. Read-only fields are skipped, and
 * so are owner-only fields for editors (they keep their stored values).
 */
export async function parseRecord(def: EntityDef, fd: FormData, admin: Pick<AdminUser, "role">): Promise<Row> {
  const errors: Record<string, string> = {};
  const values: Row = {};
  for (const f of def.fields) {
    if (f.readOnly) continue;
    if (f.ownerOnly && admin.role !== "owner") continue;
    const v = await parseField(f, fd, errors);
    if (v !== undefined) values[f.name] = v;
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return values;
}

// ---------------------------------------------------------------------------
// Per-type rules
// ---------------------------------------------------------------------------
function normalizePath(p: string): string {
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

function validate(key: EntityKey, v: Row, existing: Row | null): void {
  const errors: Record<string, string> = {};
  if ("name" in v && typeof v.name === "string") {
    const slug = slugify(v.name);
    if (!slug) errors.name = "Use at least one letter or digit.";
    else if (key !== "sales" && key !== "seo" && key !== "redirects") v.slug = slug;
  }
  switch (key) {
    case "compounds": {
      if (v.phd_slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(v.phd_slug))) errors.phd_slug = "Lowercase letters, digits and dashes only.";
      if (v.sort_order == null) v.sort_order = 0;
      v.formats = v.formats ?? [];
      break;
    }
    case "categories": {
      if (v.sort_order == null) v.sort_order = 0;
      break;
    }
    case "vendors": {
      if (v.sort_order == null) v.sort_order = 0;
      if (!existing && !("affiliate_status" in v)) v.affiliate_status = "not_applied";
      if (v.currency && !CURRENCIES.includes(String(v.currency))) errors.currency = "Unsupported currency.";
      if (Array.isArray(v.payment_methods) && !v.payment_methods.length) v.payment_methods = null;
      v.coa_labs = v.coa_labs ?? [];
      const links = v.extra_links ?? [];
      const linkList = z.array(z.object({ label: z.string().min(1).max(100), url: httpUrl })).max(20).safeParse(links);
      if (!linkList.success) errors.extra_links = 'Use a list like [{"label": "…", "url": "https://…"}].';
      else v.extra_links = linkList.data;
      const extra = v.config_extra ?? {};
      if (typeof extra !== "object" || Array.isArray(extra)) errors.config_extra = "Use a JSON object ({…}).";
      else v.config_extra = extra;
      for (const k of ["purity_min", "purity_max"]) {
        const n = v[k] as number | null;
        if (n != null && (n < 0 || n > 100)) errors[k] = "Between 0 and 100.";
      }
      if (v.purity_min != null && v.purity_max != null && (v.purity_min as number) > (v.purity_max as number)) errors.purity_max = "Must be at least the minimum.";
      if (v.code_discount_pct != null && ((v.code_discount_pct as number) < 0 || (v.code_discount_pct as number) > 100)) errors.code_discount_pct = "Between 0 and 100.";
      break;
    }
    case "sales": {
      if (v.sort_order == null) v.sort_order = 0;
      if (v.combines_with_our_code === "yes") v.combines_with_our_code = true;
      else if (v.combines_with_our_code === "no") v.combines_with_our_code = false;
      else v.combines_with_our_code = null;
      if (v.starts_at && v.ends_at && Date.parse(String(v.ends_at)) <= Date.parse(String(v.starts_at))) errors.ends_at = "Must be after the start.";
      break;
    }
    case "seo": {
      const p = normalizePath(String(v.path || ""));
      if (!/^\/[A-Za-z0-9._~/-]*$/.test(p)) errors.path = "A site path such as /about or /peptides/bpc-157.";
      v.path = p;
      if (v.canonical && !httpUrl.safeParse(v.canonical).success) errors.canonical = "Enter a full URL.";
      break;
    }
    case "redirects": {
      const src = normalizePath(String(v.source_path || ""));
      const admin = adminBase();
      if (!/^\/[^\s?#]*$/.test(src)) errors.source_path = "A path starting with /, without ? or #.";
      else if (RESERVED_PATHS.includes(src)) errors.source_path = "That's one of the site's own pages.";
      else if (RESERVED_PREFIXES.some((p) => src.startsWith(p)) || (admin && (src === admin || src.startsWith(`${admin}/`)))) errors.source_path = "That path is reserved.";
      v.source_path = src;
      const dest = String(v.destination || "");
      if (!/^\//.test(dest) && !httpUrl.safeParse(dest).success) errors.destination = "A path starting with / or a full http(s) URL.";
      else if (normalizePath(dest) === src) errors.destination = "Can't redirect a page to itself.";
      v.status_code = Number(v.status_code || 308);
      break;
    }
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

function tagsFor(key: EntityKey): CmsTag[] {
  if (key === "seo") return [CMS_TAGS.seo];
  if (key === "redirects") return [CMS_TAGS.redirects];
  return [CMS_TAGS.catalog];
}

function pathsFor(key: EntityKey, before: Row | null, after: Row | null): string[] {
  if (key === "compounds") return [before?.slug, after?.slug].filter(Boolean).map((s) => `/peptides/${s}`);
  if (key === "seo") return [before?.path, after?.path].filter(Boolean).map(String);
  return [];
}

// ---------------------------------------------------------------------------
// Save / delete
// ---------------------------------------------------------------------------
export async function getRecord(key: EntityKey, id: string): Promise<Row | null> {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await serviceClient().from(ENTITIES[key].table).select("*").eq("id", id).maybeSingle();
  return data;
}

/** Validates and saves one record; writes the audit log and refreshes the site. Returns the saved row. */
export async function saveRecord(key: EntityKey, id: string | null, fd: FormData, admin: AdminUser): Promise<Row> {
  const def = ENTITIES[key];
  const db = serviceClient();
  const existing = id ? await getRecord(key, id) : null;
  if (id && !existing) throw new Error(`That ${def.singular} no longer exists.`);
  const values = await parseRecord(def, fd, admin);
  validate(key, values, existing);

  const query = existing
    ? db.from(def.table).update(values).eq("id", id!).select("*").single()
    : db.from(def.table).insert(values).select("*").single();
  const { data: saved, error } = await query;
  if (error || !saved) throw new Error(dbMessage(error));

  const extraTags: CmsTag[] = [];
  // A vendor's offers always carry the vendor's currency.
  if (key === "vendors" && existing && existing.currency !== saved.currency) {
    await db.from("offers").update({ currency: saved.currency }).eq("vendor_id", saved.id);
  }
  // Renamed compound: keep the old page address working.
  if (key === "compounds" && existing && existing.slug !== saved.slug) {
    const from = `/peptides/${existing.slug}`;
    const to = `/peptides/${saved.slug}`;
    await db.from("redirects").delete().eq("source_path", to);
    await db
      .from("redirects")
      .upsert({ source_path: from, destination: to, status_code: 308, enabled: true, note: `Compound renamed to ${saved.name}` }, { onConflict: "source_path" });
    extraTags.push(CMS_TAGS.redirects);
  }

  const changed = changedKeys(existing, saved);
  await writeAudit(admin, {
    action: existing ? "update" : "create",
    entity: def.table,
    entityId: String(saved.id),
    summary: existing
      ? `Updated ${def.singular} "${saved[def.titleField]}"${changed.length ? ` (${changed.join(", ")})` : " (no changes)"}`
      : `Created ${def.singular} "${saved[def.titleField]}"`,
    before: existing,
    after: saved,
  });
  revalidateCms([...tagsFor(key), ...extraTags], pathsFor(key, existing, saved));
  return saved;
}

export async function deleteRecord(key: EntityKey, id: string, admin: AdminUser): Promise<void> {
  const def = ENTITIES[key];
  const existing = await getRecord(key, id);
  if (!existing) return;
  const { error } = await serviceClient().from(def.table).delete().eq("id", id);
  if (error) throw new Error(dbMessage(error));
  await writeAudit(admin, {
    action: "delete",
    entity: def.table,
    entityId: id,
    summary: `Deleted ${def.singular} "${existing[def.titleField]}"`,
    before: existing,
  });
  revalidateCms(tagsFor(key), pathsFor(key, existing, null));
}

/** Options for reference fields (id → label). */
export async function refOptions(): Promise<Record<"categories" | "vendors" | "compounds", { value: string; label: string }[]>> {
  const db = serviceClient();
  const [c, v, p] = await Promise.all([
    db.from("categories").select("id,name").order("name"),
    db.from("vendors").select("id,name").order("name"),
    db.from("compounds").select("id,name").order("name"),
  ]);
  const map = (rows: { id: string; name: string }[] | null) => (rows || []).map((r) => ({ value: r.id, label: r.name }));
  return { categories: map(c.data), vendors: map(v.data), compounds: map(p.data) };
}
