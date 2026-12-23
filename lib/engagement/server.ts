import "server-only";
import { createHash } from "node:crypto";
import { fetchPublicRows } from "@/lib/cms/public";
import { CMS_TAGS } from "@/lib/cms/tags";
import { supabasePublicConfigured } from "@/lib/supabase/env";
import { serviceClient, serviceConfigured, serviceKey } from "@/lib/supabase/service";

/**
 * Email alerts, reviews and click counts are stored in Supabase. Without the
 * keys there's nowhere to keep them, so the forms say they're paused and the
 * endpoints answer 503 instead of taking data that would go nowhere.
 */
export function engagementEnabled(): boolean {
  return supabasePublicConfigured() && serviceConfigured();
}

export const PAUSED = {
  signup: "Email alerts are paused right now. Your stars still save peptides on this device.",
  review: "Reviews are paused right now. Please try again later.",
};

/** JSON response that is never cached. */
export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** The visitor's IP as Vercel passes it. Used only for rate limits, never stored raw. */
export function clientIp(request: Request): string {
  return (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
}

/** Refuses a POST sent from another site's page (browsers always send Origin on POST). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") || request.headers.get("host"));
  } catch {
    return false;
  }
}

/** Reads a small JSON body; null when it is missing, too big or not an object. */
export async function readJson(request: Request, maxBytes = 20_000): Promise<Record<string, unknown> | null> {
  const text = await request.text().catch(() => "");
  if (!text || text.length > maxBytes) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * A per-key cap kept in memory (per server instance), for cheap endpoints
 * where a database round trip per request isn't worth it. The key (an IP) is
 * never stored anywhere else.
 */
export function memoryLimiter(max: number, windowMs: number): (key: string) => boolean {
  const recent = new Map<string, { n: number; until: number }>();
  return (key) => {
    const now = Date.now();
    if (recent.size > 5000) for (const [k, v] of recent) if (v.until < now) recent.delete(k);
    const r = recent.get(key);
    if (!r || r.until < now) {
      recent.set(key, { n: 1, until: now + windowMs });
      return true;
    }
    r.n++;
    return r.n <= max;
  };
}

/** Common bot checks the forms send: a hidden "website" field and the time since the form appeared. */
export function botCheck(body: Record<string, unknown>): "bot" | "too-fast" | null {
  if (typeof body.website === "string" && body.website.trim()) return "bot";
  const ms = Number(body.form_ms);
  if (Number.isFinite(ms) && ms < 3000) return "too-fast";
  return null;
}

// ---------------------------------------------------------------------------
// Rate limits for the public forms
// ---------------------------------------------------------------------------
type RateKind = "subscribe" | "watchlist" | "review" | "unsubscribe";

function hashKey(kind: RateKind, scope: string, value: string): string {
  const pepper = serviceKey() || "dp";
  return createHash("sha256").update(`${pepper}:public:${kind}:${scope}:${value.trim().toLowerCase()}`).digest("hex");
}

/**
 * Counts this submission against each limit (per IP, and optionally per
 * email). Returns false, recording nothing, when any limit is already used up.
 * Counts are stored hashed and deleted after an hour.
 */
export async function allowSubmission(kind: RateKind, limits: { scope: string; value: string; max: number }[]): Promise<boolean> {
  // One atomic call (public.rate_allow): it also deletes counts older than an hour.
  const { data, error } = await serviceClient().rpc("rate_allow", {
    p_kind: kind,
    p_keys: limits.map((l) => hashKey(kind, l.scope, l.value)),
    p_max: limits.map((l) => l.max),
  });
  if (error) throw new Error(error.message);
  return data === true;
}

// ---------------------------------------------------------------------------
// What the site lists (so stored names are real compounds and vendors)
// ---------------------------------------------------------------------------
export interface KnownNames {
  vendors: Map<string, string>; // exact vendor name -> vendor id (visible vendors)
  compounds: Set<string>; // exact compound names (visible compounds)
}

let namesCache: { at: number; value: KnownNames } | null = null;

export async function knownNames(): Promise<KnownNames> {
  if (namesCache && Date.now() - namesCache.at < 10 * 60_000) return namesCache.value;
  const [vendors, compounds] = await Promise.all([
    fetchPublicRows<{ id: string; name: string }>("vendors", "id,name", "name", CMS_TAGS.catalog),
    fetchPublicRows<{ name: string }>("compounds", "name", "name", CMS_TAGS.catalog),
  ]);
  const value = { vendors: new Map(vendors.map((v) => [v.name, v.id])), compounds: new Set(compounds.map((c) => c.name)) };
  namesCache = { at: Date.now(), value };
  return value;
}

/** Saved-peptide lists: real compound names only, de-duplicated, capped. */
export function cleanFavourites(raw: unknown, compounds: Set<string>): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const v of raw) {
    if (typeof v === "string" && compounds.has(v)) out.add(v);
    if (out.size >= 300) break;
  }
  return [...out];
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const TOKEN_RE = /^[0-9a-f]{64}$/;

/** "jane.doe@example.com" -> "j•••e@example.com" (for pages and the audit log). */
export function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "•••";
  const head = user.slice(0, 1);
  const tail = user.length > 2 ? user.slice(-1) : "";
  return `${head}•••${tail}@${domain}`;
}
