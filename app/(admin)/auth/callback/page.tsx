import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AuthCallback } from "@/components/admin/AuthCallback";
import { adminBase, supabasePublicConfigured } from "@/lib/supabase/env";
import { serviceConfigured } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Signing in", robots: { index: false, follow: false } };

/** Landing page for invite and password-reset links (Supabase redirects here). */
export default async function AuthCallbackPage() {
  await connection(); // decided per request: the admin may be switched off
  if (!adminBase() || !supabasePublicConfigured() || !serviceConfigured()) notFound();
  return (
    <main className="a-auth">
      <div className="a-auth-card">
        <AuthCallback />
      </div>
    </main>
  );
}
