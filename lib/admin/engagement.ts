import "server-only";
import { serviceClient } from "@/lib/supabase/service";
import { fetchAll } from "./queries";

export const ENGAGEMENT_PAGE = 50;

export type SubscriberStatus = "subscribed" | "unsubscribed";
export type ReviewStatus = "pending" | "approved" | "rejected";

export interface SubscriberRow {
  id: string;
  email: string;
  status: SubscriberStatus;
  topics: string[];
  favourites: string[];
  source: string | null;
  manage_token: string;
  consent_text: string | null;
  subscribed_at: string;
  unsubscribed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReviewRow {
  id: string;
  vendor_id: string;
  rating: number;
  reviewer_name: string;
  review_text: string;
  status: ReviewStatus;
  moderated_at: string | null;
  created_at: string;
  vendors: { name: string } | null;
}

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const safeSearch = (q: string) => q.replace(/[%_,()*"\\]/g, " ").trim().slice(0, 100);

export async function listSubscribers(opts: { status?: SubscriberStatus | "all"; q?: string; page?: number }) {
  const page = Math.max(1, opts.page || 1);
  let query = serviceClient().from("subscribers").select("*", { count: "exact" }).order("created_at", { ascending: false });
  if (opts.status && opts.status !== "all") query = query.eq("status", opts.status);
  const q = safeSearch(opts.q || "");
  if (q) query = query.ilike("email", `%${q}%`);
  const { data, count, error } = await query.range((page - 1) * ENGAGEMENT_PAGE, page * ENGAGEMENT_PAGE - 1);
  if (error) throw new Error(error.message);
  return { rows: (data || []) as SubscriberRow[], count: count ?? 0 };
}

export async function allSubscribers(): Promise<SubscriberRow[]> {
  return fetchAll<SubscriberRow>((from, to) => serviceClient().from("subscribers").select("*").order("created_at").range(from, to));
}

export async function listReviews(opts: { status?: ReviewStatus | "all"; page?: number }) {
  const page = Math.max(1, opts.page || 1);
  let query = serviceClient()
    .from("reviews")
    .select("id,vendor_id,rating,reviewer_name,review_text,status,moderated_at,created_at,vendors(name)", { count: "exact" })
    .order("created_at", { ascending: false });
  if (opts.status && opts.status !== "all") query = query.eq("status", opts.status);
  const { data, count, error } = await query.range((page - 1) * ENGAGEMENT_PAGE, page * ENGAGEMENT_PAGE - 1);
  if (error) throw new Error(error.message);
  return { rows: (data || []) as unknown as ReviewRow[], count: count ?? 0 };
}

export async function allReviews(): Promise<ReviewRow[]> {
  // A review belongs to one vendor, so PostgREST returns vendors as an object (the generic client types it as an array).
  return fetchAll<ReviewRow>(
    (from, to) =>
      serviceClient()
        .from("reviews")
        .select("id,vendor_id,rating,reviewer_name,review_text,status,moderated_at,created_at,vendors(name)")
        .order("created_at")
        .range(from, to) as unknown as PromiseLike<{ data: ReviewRow[] | null; error: { message: string } | null }>
  );
}

/** Click totals for the last `days` days, by vendor, by compound and by both. */
export async function clickReport(days: number) {
  const since = daysAgo(days - 1).slice(0, 10);
  const { data, error } = await serviceClient().rpc("click_totals", { p_since: since });
  if (error) throw new Error(error.message);
  const rows = ((data || []) as { peptide: string; vendor: string; clicks: number }[]).map((r) => ({ ...r, clicks: Number(r.clicks) }));
  const sum = (key: "vendor" | "peptide") => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r[key], (m.get(r[key]) || 0) + r.clicks);
    return [...m.entries()].map(([name, clicks]) => ({ name, clicks })).sort((a, b) => b.clicks - a.clicks || a.name.localeCompare(b.name));
  };
  return {
    since,
    total: rows.reduce((n, r) => n + r.clicks, 0),
    byVendor: sum("vendor"),
    byCompound: sum("peptide"),
    pairs: [...rows].sort((a, b) => b.clicks - a.clicks || a.peptide.localeCompare(b.peptide)),
  };
}

/** Daily click rows (for CSV export). */
export async function clickDays(days: number) {
  const since = daysAgo(days - 1).slice(0, 10);
  return fetchAll<{ day: string; peptide: string; vendor: string; clicks: number }>((from, to) =>
    serviceClient().from("click_counts").select("day,peptide,vendor,clicks").gte("day", since).order("day").order("peptide").order("vendor").range(from, to)
  );
}

/** Numbers for the dashboard. */
export async function engagementStats() {
  const db = serviceClient();
  const head = { count: "exact" as const, head: true };
  const [subscribed, unsubscribed, newWeek, pending, approved, clicks] = await Promise.all([
    db.from("subscribers").select("id", head).eq("status", "subscribed"),
    db.from("subscribers").select("id", head).eq("status", "unsubscribed"),
    db.from("subscribers").select("id", head).gte("created_at", daysAgo(7)),
    db.from("reviews").select("id", head).eq("status", "pending"),
    db.from("reviews").select("id", head).eq("status", "approved"),
    clickReport(7).catch(() => ({ total: 0 })),
  ]);
  return {
    subscribed: subscribed.count ?? 0,
    unsubscribed: unsubscribed.count ?? 0,
    newWeek: newWeek.count ?? 0,
    pendingReviews: pending.count ?? 0,
    approvedReviews: approved.count ?? 0,
    clicksWeek: clicks.total,
  };
}
