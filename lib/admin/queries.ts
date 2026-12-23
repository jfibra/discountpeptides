import "server-only";
import { serviceClient } from "@/lib/supabase/service";
import type { OfferView, VendorOption } from "@/components/admin/OffersEditor";

export type OfferStatus = "all" | "stale" | "errors" | "hidden" | "live";

/** Reads every row of a query in pages of 1000 (PostgREST's limit). */
export async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function vendorOptions(): Promise<VendorOption[]> {
  const { data } = await serviceClient().from("vendors").select("id,name,currency,allow_sales").order("name");
  return (data || []) as VendorOption[];
}

export function staleCutoff(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

export async function loadOffers(f: {
  compoundId?: string;
  vendorId?: string;
  q?: string;
  status?: OfferStatus;
  staleDays: number;
}): Promise<OfferView[]> {
  const db = serviceClient();
  let compoundIds: string[] | null = null;
  if (f.q) {
    const safe = f.q.replace(/[%_,()*"\\]/g, " ").trim();
    const { data } = await db.from("compounds").select("id").ilike("name", `%${safe}%`);
    compoundIds = (data || []).map((r) => r.id as string);
    if (!compoundIds.length) return [];
  }
  type Joined = OfferView & { compounds: { name: string; slug: string } | null };
  const rows = await fetchAll<Joined>((from, to) => {
    let q = db.from("offers").select("*, compounds(name,slug)").order("id").range(from, to);
    if (f.compoundId) q = q.eq("compound_id", f.compoundId);
    if (f.vendorId) q = q.eq("vendor_id", f.vendorId);
    if (compoundIds) q = q.in("compound_id", compoundIds);
    switch (f.status) {
      case "stale":
        q = q.eq("visible", true).or(`last_checked_at.is.null,last_checked_at.lt.${staleCutoff(f.staleDays)}`);
        break;
      case "errors":
        q = q.or("last_check_error.not.is.null,product_url.is.null");
        break;
      case "hidden":
        q = q.eq("visible", false);
        break;
      case "live":
        q = q.eq("is_live", true);
        break;
    }
    return q;
  });
  return rows
    .map((r) => ({ ...r, compound_name: r.compounds?.name, compound_slug: r.compounds?.slug, compounds: undefined }))
    .sort(
      (a, b) =>
        String(a.compound_name).localeCompare(String(b.compound_name)) ||
        a.format.localeCompare(b.format) ||
        (Number(a.amount_mg) || 0) - (Number(b.amount_mg) || 0) ||
        a.size_label.localeCompare(b.size_label) ||
        Number(a.price) - Number(b.price)
    ) as OfferView[];
}

export async function dashboardStats(staleDays: number) {
  const db = serviceClient();
  const count = async (table: string, apply?: (q: any) => any) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    let q = db.from(table).select("*", { count: "exact", head: true });
    if (apply) q = apply(q);
    const { count: n } = await q;
    return n ?? 0;
  };
  const now = new Date().toISOString();
  const [
    compounds, compoundsHidden, vendors, vendorsHidden, offers, offersHidden, offersLive, categories,
    salesActive, admins, stale, failed, noLink, hiddenByCheck,
    { data: broken }, { data: vendorsNoSite }, { data: recent },
  ] = await Promise.all([
    count("compounds"),
    count("compounds", (q) => q.eq("visible", false)),
    count("vendors"),
    count("vendors", (q) => q.eq("visible", false)),
    count("offers"),
    count("offers", (q) => q.eq("visible", false)),
    count("offers", (q) => q.eq("visible", true).eq("is_live", true)),
    count("categories"),
    count("sales_banners", (q) => q.eq("visible", true).or(`ends_at.is.null,ends_at.gt.${now}`)),
    count("admins"),
    count("offers", (q) => q.eq("visible", true).or(`last_checked_at.is.null,last_checked_at.lt.${staleCutoff(staleDays)}`)),
    count("offers", (q) => q.not("last_check_error", "is", null)),
    count("offers", (q) => q.eq("visible", true).is("product_url", null)),
    count("offers", (q) => q.eq("visible", false).not("last_check_error", "is", null)),
    db
      .from("offers")
      .select("id,compound_id,size_label,format,product_url,last_check_error,visible, compounds(name), vendors(name)")
      .or("last_check_error.not.is.null,product_url.is.null")
      .order("visible", { ascending: false })
      .limit(12),
    db.from("vendors").select("id,name").eq("visible", true).is("site_url", null).limit(10),
    db.from("audit_log").select("id,at,actor_email,action,entity,summary").order("at", { ascending: false }).limit(8),
  ]);
  return {
    counts: { compounds, compoundsHidden, vendors, vendorsHidden, offers, offersHidden, offersLive, categories, salesActive, admins },
    stale,
    failed,
    noLink,
    hiddenByCheck,
    broken: (broken || []) as unknown as {
      id: string; compound_id: string; size_label: string; format: string; product_url: string | null; last_check_error: string | null; visible: boolean;
      compounds: { name: string } | null; vendors: { name: string } | null;
    }[],
    vendorsNoSite: vendorsNoSite || [],
    recent: recent || [],
  };
}
