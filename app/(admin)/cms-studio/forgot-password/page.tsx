import type { Metadata } from "next";
import { ForgotForm } from "@/components/admin/AuthForms";
import { requireGate } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Reset password" };

export default async function ForgotPasswordPage() {
  const base = await requireGate();
  return (
    <main className="a-auth">
      <div className="a-auth-card">
        <h1>Reset your password</h1>
        <p>We&apos;ll email a link to set a new one.</p>
        <ForgotForm base={base} />
      </div>
    </main>
  );
}
