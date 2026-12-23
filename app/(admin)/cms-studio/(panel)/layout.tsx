import { AdminNav } from "@/components/admin/AdminNav";
import { SignOutButton } from "@/components/admin/SignOutButton";
import { requireAdmin } from "@/lib/admin/auth";

/** Every page in the panel is for signed-in admins only (anyone else gets a 404). */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="a-shell">
      <aside className="a-side">
        <a className="a-brand" href={admin.base}>
          Discount Peptides
          <small>Studio</small>
        </a>
        <AdminNav base={admin.base} isOwner={admin.role === "owner"} />
        <div className="a-side-foot">
          <div>
            {admin.email}
            <br />
            {admin.role}
            {admin.aal === "aal2" ? " · 2-step" : ""}
          </div>
          <SignOutButton />
        </div>
      </aside>
      <main className="a-main">{children}</main>
    </div>
  );
}
