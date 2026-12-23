import "server-only";
import { supabaseAnonKey, supabasePublicConfigured, supabaseUrl } from "@/lib/supabase/env";
import { CMS_REVALIDATE_SECONDS, type CmsTag } from "./tags";

const PAGE = 1000; // PostgREST's default max rows per request on Supabase
/** During `next build` many pages render at once: wait longer, retry more. */
const BUILDING = process.env.NEXT_PHASE === "phase-production-build";

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  const attempts = BUILDING ? 4 : 2;
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts) throw err;
      await new Promise((r) => setTimeout(r, 400 * i * i));
    }
  }
}

/**
 * Reads a table through the public REST API with the anon key, so Row Level
 * Security limits it to visible rows. Responses go through Next's data cache
 * under `tag`, which admin actions expire on every change.
 */
export async function fetchPublicRows<T>(table: string, select: string, order: string, tag: CmsTag): Promise<T[]> {
  if (!supabasePublicConfigured()) throw new Error("Supabase is not configured");
  const out: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const qs = new URLSearchParams({ select, order, limit: String(PAGE), offset: String(offset) });
    const rows = await withRetry(async () => {
      const res = await fetch(`${supabaseUrl()}/rest/v1/${table}?${qs}`, {
        headers: { apikey: supabaseAnonKey(), Authorization: `Bearer ${supabaseAnonKey()}`, Accept: "application/json" },
        next: { tags: [tag], revalidate: CMS_REVALIDATE_SECONDS },
        signal: AbortSignal.timeout(BUILDING ? 30000 : 8000),
      });
      if (!res.ok) throw new Error(`Supabase ${table}: HTTP ${res.status}`);
      return (await res.json()) as T[];
    });
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}
