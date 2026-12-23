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
  let raw = String(process.env.ADMIN_PATH || "").trim();
  // A full address ("https://site/studio-x7k2q9") works too: only its path is used.
  if (/^https?:\/\//i.test(raw)) {
    try {
      raw = new URL(raw).pathname;
    } catch {
      return null;
    }
  }
  raw = raw.replace(/^\/+|\/+$/g, "");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(raw)) return null;
  if (raw === ADMIN_INTERNAL.slice(1)) return null;
  return raw;
}

/** Public base of the admin, e.g. "/studio-x7k2q9". */
export function adminBase(): string | null {
  const seg = adminSegment();
  return seg ? `/${seg}` : null;
}
