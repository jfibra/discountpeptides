import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/AuthForms";
import { getAdmin, requireGate } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage() {
  const base = await requireGate();
  if (await getAdmin()) redirect(base);
  return (
    <main className="a-auth">
      <div className="a-auth-card">
        <h1>Sign in</h1>
        <p>Discount Peptides studio</p>
        <LoginForm base={base} />
      </div>
    </main>
  );
}
