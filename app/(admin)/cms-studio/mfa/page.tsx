import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MfaForm } from "@/components/admin/AuthForms";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Two-step sign-in" };

export default async function MfaPage() {
  const admin = await requireAdmin({ allowPendingMfa: true });
  if (!admin.hasMfa || admin.aal === "aal2") redirect(admin.base);
  return (
    <main className="a-auth">
      <div className="a-auth-card">
        <h1>Enter your code</h1>
        <p>Open your authenticator app and enter the code for Discount Peptides.</p>
        <MfaForm />
      </div>
    </main>
  );
}
