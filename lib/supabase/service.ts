import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

let client: SupabaseClient | null = null;

/** The server-only key, under either name (Supabase now calls it the secret key). */
export function serviceKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";
}

/**
 * Service-role client. Bypasses RLS, so it is only ever used on the server,
 * after requireAdmin() has checked the caller.
 */
export function serviceClient(): SupabaseClient {
  const key = serviceKey();
  if (!supabaseUrl() || !key) throw new Error("Supabase service role is not configured");
  if (!client) {
    client = createClient(supabaseUrl(), key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}

export function serviceConfigured(): boolean {
  return Boolean(supabaseUrl() && serviceKey());
}
