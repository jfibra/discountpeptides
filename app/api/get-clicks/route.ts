import { serviceClient } from "@/lib/supabase/service";
import { engagementEnabled } from "@/lib/engagement/server";

const DAYS = 90;

/** Click totals for the last 90 days as { "peptide|||vendor": clicks } (the shape the pages expect). */
export async function GET() {
  const out: Record<string, number> = {};
  if (engagementEnabled()) {
    const since = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
    const { data, error } = await serviceClient().rpc("click_totals", { p_since: since });
    // A failed read isn't cached, so a database hiccup doesn't hide the badges for long.
    if (error) return Response.json(out, { headers: { "Cache-Control": "no-store" } });
    for (const r of (data || []) as { peptide: string; vendor: string; clicks: number }[]) out[`${r.peptide}|||${r.vendor}`] = Number(r.clicks);
  }
  return Response.json(out, { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=3600" } });
}
