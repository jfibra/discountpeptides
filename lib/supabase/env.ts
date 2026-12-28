/**
 * Supabase and admin settings, read from the environment.
 *   NEXT_PUBLIC_SUPABASE_URL                                 public
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY or
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY                     public (RLS applies)
 *   SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY         server only, never sent to the browser
 *   ADMIN_PATH                                               secret admin address, e.g. /studio-x7k2q9
 *                                                            (a full URL to it works too)
 */

/** Internal route the proxy rewrites ADMIN_PATH onto. Direct requests to it get a 404. */
export const ADMIN_INTERNAL = "/cms-studio";

export function supabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
}

export function supabaseAnonKey(): string {
  // Either name: Supabase now calls it the publishable key.
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
}

/**
 * Headers for an anonymous REST call. Works with the publishable key
 * (sb_publishable_…, sent on `apikey` only, as Supabase asks) and with the
 * legacy JWT anon key (also sent as the Bearer token).
 */
export function anonRestHeaders(): Record<string, string> {
  const key = supabaseAnonKey();
  return key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

export function supabasePublicConfigured(): boolean {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}

/**
 * The admin path's single segment ("studio-x7k2q9"), or null when ADMIN_PATH is
 * unset or unusable. At least 8 characters of letters, digits, "-" or "_", so
 * a short guessable value such as "/admin" turns the admin off instead.
 */
export function adminSegment(): string | null {
  const value = String(process.env.ADMIN_PATH || "");
  if (!value.trim()) return null;
  // Quotes pasted along with the value are ignored.
  let raw = value.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  // A full address ("https://site/studio-x7k2q9") works too: only its path is used.
  if (/^https?:\/\//i.test(raw)) {
    try {
      raw = new URL(raw).pathname;
    } catch {
      return unusable("it starts with http but isn't a valid URL");
    }
  }
  raw = raw.replace(/^\/+|\/+$/g, "");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(raw)) {
    return unusable(`its path must be 8–64 letters, digits, "-" or "_" with no other slashes (got ${raw.length} characters)`);
  }
  if (raw === ADMIN_INTERNAL.slice(1)) return unusable("it can't be the internal route name");
  return raw;
}

let warned = false;
/** Says once in the server log why a set ADMIN_PATH was ignored (never the value itself). */
function unusable(reason: string): null {
  if (!warned && typeof window === "undefined") {
    warned = true;
    console.warn(`[admin] ADMIN_PATH is set but ignored, so the admin is off: ${reason}.`);
  }
  return null;
}

/** Public base of the admin, e.g. "/studio-x7k2q9". */
export function adminBase(): string | null {
  const seg = adminSegment();
  return seg ? `/${seg}` : null;
}
