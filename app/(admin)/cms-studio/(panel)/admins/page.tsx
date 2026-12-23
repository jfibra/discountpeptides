import type { Metadata } from "next";
import { AdminRow, InviteForm } from "@/components/admin/AdminsManager";
import { requireAdmin } from "@/lib/admin/auth";
import { serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Admins" };

export default async function AdminsPage() {
  const admin = await requireAdmin();
  if (admin.role !== "owner") {
    return (
      <>
        <div className="a-head"><h1>Admins</h1></div>
        <p className="a-note warn">Only owners can manage admins.</p>
      </>
    );
  }
  const db = serviceClient();
  const { data: admins } = await db.from("admins").select("*").order("created_at");
  const users = await Promise.all((admins || []).map((a) => db.auth.admin.getUserById(a.user_id)));
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Admins</h1>
          <p>Invite-only: there is no public sign-up. Invitees get a link to set their password.</p>
        </div>
      </div>
      <div className="a-table-wrap" style={{ marginBottom: 20 }}>
        <table className="a-table">
          <thead><tr><th>Email</th><th>Status</th><th>Two-step</th><th>Last sign-in</th><th>Role</th></tr></thead>
          <tbody>
            {(admins || []).map((a, i) => {
              const u = users[i].data.user;
              const mfa = (u?.factors || []).some((f) => f.status === "verified");
              return (
                <tr key={a.user_id}>
                  <td>{a.email}{a.user_id === admin.id ? <span className="a-muted"> (you)</span> : ""}</td>
                  <td>{u?.last_sign_in_at ? <span className="a-pill ok">Active</span> : <span className="a-pill warn">Invited</span>}</td>
                  <td>{mfa ? <span className="a-pill ok">On</span> : <span className="a-pill">Off</span>}</td>
                  <td className="a-small">{u?.last_sign_in_at ? new Date(u.last_sign_in_at).toISOString().slice(0, 16).replace("T", " ") : "—"}</td>
                  <td><AdminRow userId={a.user_id} role={a.role} isSelf={a.user_id === admin.id} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <section className="a-panel">
        <h2>Invite an admin</h2>
        <InviteForm />
      </section>
    </>
  );
}
