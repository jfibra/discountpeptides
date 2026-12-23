import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { adminBase } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serviceClient, serviceConfigured } from "@/lib/supabase/service";
import { ADMIN_GATE_HEADER, adminGateValue } from "./gate";

export type AdminRole = "owner" | "editor";

export interface AdminUser {
  id: string;
  email: string;
  role: AdminRole;
  /** Session assurance level: aal2 after a TOTP code this session. */
  aal: "aal1" | "aal2";
  /** The user has a verified TOTP factor. */
  hasMfa: boolean;
  /** Authentication methods of this session (password, invite, recovery, totp, ...). */
  methods: string[];
}

/** True when the request came through ADMIN_PATH (set by proxy.ts, unforgeable). */
export async function viaAdminPath(): Promise<boolean> {
  await connection(); // always per request: never prerender an admin page at build time
  if (!adminBase() || !serviceConfigured()) return false;
  return (await headers()).get(ADMIN_GATE_HEADER) === adminGateValue();
}

/** Public base path of the admin, e.g. "/studio-x7k2q9". 404 if the admin is off or reached any other way. */
export async function requireGate(): Promise<string> {
  if (!(await viaAdminPath())) notFound();
  return adminBase()!;
}

/**
 * The signed-in admin, or null (not signed in, not in the admins table).
 * Looked up once per request and session: the layout and the page share it,
 * and a sign-in step that changes the session cookie gets a fresh lookup.
 */
export async function getAdmin(): Promise<AdminUser | null> {
  if (!serviceConfigured()) return null;
  const session = (await cookies())
    .getAll()
    .filter((c) => c.name.startsWith("sb-"))
    .map((c) => `${c.name}=${c.value}`)
    .join(";");
  return lookupAdmin(session);
}

const lookupAdmin = cache(async (session: string): Promise<AdminUser | null> => {
  if (!session) return null; // no Supabase cookie: nobody is signed in
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  // aal comes from the verified JWT. Whether the user has a TOTP factor is asked
  // of the Auth admin API: the user object in the session cookie isn't signed,
  // so trusting its factor list would let someone skip the second step.
  const aal = claims.aal === "aal2" ? "aal2" : "aal1";
  const [{ data: row }, factors] = await Promise.all([
    serviceClient().from("admins").select("user_id,email,role").eq("user_id", claims.sub).maybeSingle(),
    aal === "aal2" ? null : serviceClient().auth.admin.mfa.listFactors({ userId: claims.sub }),
  ]);
  if (!row) return null;
  if (factors?.error) throw new Error(`Could not check two-step sign-in: ${factors.error.message}`);
  const hasMfa = aal === "aal2" || (factors?.data?.factors || []).some((x) => x.status === "verified");
  const amr = (claims.amr as unknown[] | undefined) || [];
  return {
    id: row.user_id,
    email: row.email,
    role: row.role as AdminRole,
    aal,
    hasMfa,
    methods: amr.map((m) => (typeof m === "string" ? m : String((m as { method?: string }).method || ""))),
  };
});

/**
 * For admin pages. Anyone who isn't a signed-in admin gets a 404; an admin
 * with TOTP turned on must enter a code first.
 */
export async function requireAdmin(opts: { allowPendingMfa?: boolean } = {}): Promise<AdminUser & { base: string }> {
  const base = await requireGate();
  const admin = await getAdmin();
  if (!admin) notFound();
  if (admin.hasMfa && admin.aal !== "aal2" && !opts.allowPendingMfa) redirect(`${base}/mfa`);
  return { ...admin, base };
}

export class NotAllowedError extends Error {
  constructor(message = "You don't have access to do that.") {
    super(message);
  }
}

/** For server actions: like requireAdmin, but throws instead of rendering a 404. */
export async function requireAdminAction(opts: { role?: AdminRole; allowPendingMfa?: boolean } = {}): Promise<AdminUser & { base: string }> {
  if (!(await viaAdminPath())) throw new NotAllowedError();
  const admin = await getAdmin();
  if (!admin) throw new NotAllowedError();
  if (admin.hasMfa && admin.aal !== "aal2" && !opts.allowPendingMfa) throw new NotAllowedError("Enter your authenticator code first.");
  if (opts.role === "owner" && admin.role !== "owner") throw new NotAllowedError("Only owners can do that.");
  return { ...admin, base: adminBase()! };
}

/** Origin of the current request (for invite / reset links), e.g. https://discountpeptides.vercel.app */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
