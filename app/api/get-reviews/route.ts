import { CMS_TAGS } from "@/lib/cms/tags";
import { engagementEnabled } from "@/lib/engagement/server";
import { anonRestHeaders, supabaseUrl } from "@/lib/supabase/env";

type Row = { rating: number; reviewer_name: string; review_text: string; created_at: string; vendors: { name: string } | null };

/**
 * Approved reviews for /suppliers, read with the publishable key, so Row Level
 * Security only lets approved reviews of visible vendors through.
 */
export async function GET() {
  let out: { vendor: string; rating: number; reviewer_name: string; review_text: string; date_submitted: string }[] = [];
  if (engagementEnabled()) {
    try {
      const qs = new URLSearchParams({
        select: "rating,reviewer_name,review_text,created_at,vendors(name)",
        status: "eq.approved",
        order: "created_at.desc",
        limit: "1000",
      });
      const res = await fetch(`${supabaseUrl()}/rest/v1/reviews?${qs}`, {
        headers: { ...anonRestHeaders(), Accept: "application/json" },
        next: { tags: [CMS_TAGS.reviews], revalidate: 300 },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`reviews ${res.status}`);
      out = ((await res.json()) as Row[])
        .filter((r) => r.vendors?.name)
        .map((r) => ({ vendor: r.vendors!.name, rating: r.rating, reviewer_name: r.reviewer_name, review_text: r.review_text, date_submitted: r.created_at }));
    } catch {
      // Reviews are extra: the page works without them. A failed read isn't cached.
      return Response.json([], { headers: { "Cache-Control": "no-store" } });
    }
  }
  return Response.json(out, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" } });
}
