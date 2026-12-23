import type { Metadata } from "next";
import { ChangePasswordForm, MfaSetup } from "@/components/admin/AccountForms";
import { requireAdmin } from "@/lib/admin/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const admin = await requireAdmin();
  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verified = factors?.totp?.find((f) => f.status === "verified") ?? null;
  return (
    <>
      <div className="a-head">
        <div>
          <h1>My account</h1>
          <p>{admin.email} · {admin.role}</p>
        </div>
      </div>
      <section className="a-panel">
        <h2>Two-step sign-in</h2>
        <MfaSetup factorId={verified?.id ?? null} aal={admin.aal} />
      </section>
      <section className="a-panel">
        <h2>Change password</h2>
        <ChangePasswordForm />
      </section>
    </>
  );
}
