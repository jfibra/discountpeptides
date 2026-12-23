import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/auth";
import { serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Site copy" };

export default async function CopyList() {
  const admin = await requireAdmin();
  const { data } = await serviceClient().from("site_copy").select("key,label,page,format,enabled,updated_at").order("sort_order");
  const byPage = new Map<string, NonNullable<typeof data>>();
  for (const r of data || []) {
    if (!byPage.has(r.page)) byPage.set(r.page, []);
    byPage.get(r.page)!.push(r);
  }
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Site copy</h1>
          <p>Text blocks on the public pages: hero, top strips, disclaimers, contact, about and privacy. Turning a block off shows the built-in text again.</p>
        </div>
      </div>
      {[...byPage.entries()].map(([page, rows]) => (
        <section key={page} className="a-panel">
          <h2>{page}</h2>
          <div className="a-table-wrap">
            <table className="a-table">
              <thead><tr><th>Block</th><th>Key</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td><a className="row-link" href={`${admin.base}/copy/${encodeURIComponent(r.key)}`}>{r.label}</a></td>
                    <td><code>{r.key}</code></td>
                    <td>{r.enabled ? <span className="a-pill ok">On</span> : <span className="a-pill">Built-in text</span>}</td>
                    <td className="a-small">{String(r.updated_at).slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
