import type { Metadata } from "next";
import { SetPasswordForm } from "@/components/admin/AuthForms";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Set your password" };

export default async function SetPasswordPage() {
  const admin = await requireAdmin();
  return (
    <main className="a-auth">
      <div className="a-auth-card">
        <h1>Set your password</h1>
        <p>Signed in as {admin.email}.</p>
        <SetPasswordForm />
      </div>
    </main>
  );
}
