/**
 * Supabase and admin settings, read from the environment.
 *   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY  public (RLS applies)
 *   SUPABASE_SERVICE_ROLE_KEY                                server only, never sent to the browser
 *   ADMIN_PATH                                               secret admin address, e.g. /studio-x7k2q9
 */

/** Internal route the proxy rewrites ADMIN_PATH onto. Direct requests to it get a 404. */
export const ADMIN_INTERNAL = "/cms-studio";

export function supabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
}

export function supabaseAnonKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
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
  const raw = String(process.env.ADMIN_PATH || "").trim().replace(/^\/+|\/+$/g, "");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(raw)) return null;
  if (raw === ADMIN_INTERNAL.slice(1)) return null;
  return raw;
}

/** Public base of the admin, e.g. "/studio-x7k2q9". */
export function adminBase(): string | null {
  const seg = adminSegment();
  return seg ? `/${seg}` : null;
}
