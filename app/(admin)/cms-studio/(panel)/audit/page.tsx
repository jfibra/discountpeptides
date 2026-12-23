import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/auth";
import { serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Audit log" };

const PAGE = 50;

function diff(before: unknown, after: unknown): { key: string; from: unknown; to: unknown }[] {
  if (!before || !after || typeof before !== "object" || typeof after !== "object" || Array.isArray(before) || Array.isArray(after)) return [];
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  return [...new Set([...Object.keys(b), ...Object.keys(a)])]
    .filter((k) => JSON.stringify(b[k] ?? null) !== JSON.stringify(a[k] ?? null))
    .map((k) => ({ key: k, from: b[k], to: a[k] }));
}

const show = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const entity = (sp.entity || "").replace(/[^a-z_]/g, "");
  let q = serviceClient().from("audit_log").select("*", { count: "exact" }).order("at", { ascending: false });
  if (entity) q = q.eq("entity", entity);
  const { data, count } = await q.range((page - 1) * PAGE, page * PAGE - 1);
  const pages = Math.max(1, Math.ceil((count || 0) / PAGE));
  const entities = ["offers", "compounds", "vendors", "categories", "sales_banners", "site_copy", "seo_pages", "redirects", "media", "reviews", "subscribers", "admins", "account", "cms"];
  const link = (p: number) => `${admin.base}/audit?${new URLSearchParams({ ...(entity ? { entity } : {}), page: String(p) })}`;
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Audit log</h1>
          <p>Every change made in the studio: who, what, and the values before and after.</p>
        </div>
        <a className="a-btn ghost" href={`${admin.base}/export/audit`}>Export CSV</a>
      </div>
      <form className="a-toolbar" method="get">
        <select className="a-select" name="entity" defaultValue={entity} aria-label="Area">
          <option value="">Everything</option>
          {entities.map((e) => <option key={e} value={e}>{e.replace("_", " ")}</option>)}
        </select>
        <button className="a-btn ghost">Filter</button>
        <span className="a-muted a-small">{count ?? 0} entries</span>
      </form>
      <div className="a-table-wrap">
        <table className="a-table">
          <thead><tr><th>When (UTC)</th><th>Who</th><th>Action</th><th>What</th></tr></thead>
          <tbody>
            {(data || []).map((r) => {
              const d = diff(r.before, r.after);
              return (
                <tr key={r.id}>
                  <td className="a-small" style={{ whiteSpace: "nowrap", verticalAlign: "top" }}>{new Date(r.at).toISOString().slice(0, 19).replace("T", " ")}</td>
                  <td className="a-small" style={{ verticalAlign: "top" }}>{r.actor_email || "system"}</td>
                  <td style={{ verticalAlign: "top" }}><span className="a-pill">{r.action}</span></td>
                  <td>
                    <div>{r.summary}</div>
                    {(r.before || r.after) && (
                      <details className="a-details">
                        <summary className="a-small">Details</summary>
                        {d.length ? (
                          <table className="a-table" style={{ marginTop: 6 }}>
                            <thead><tr><th>Field</th><th>Before</th><th>After</th></tr></thead>
                            <tbody>
                              {d.map((x) => (
                                <tr key={x.key}>
                                  <td><code>{x.key}</code></td>
                                  <td className="a-small" style={{ wordBreak: "break-word" }}>{show(x.from).slice(0, 400)}</td>
                                  <td className="a-small" style={{ wordBreak: "break-word" }}>{show(x.to).slice(0, 400)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ) : (
                          <div className="a-diff">
                            <pre>{JSON.stringify(r.before, null, 2)?.slice(0, 5000) ?? "—"}</pre>
                            <pre>{JSON.stringify(r.after, null, 2)?.slice(0, 5000) ?? "—"}</pre>
                          </div>
                        )}
                      </details>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!data?.length && <p className="a-empty">No entries.</p>}
      </div>
      {pages > 1 && (
        <div className="a-pager">
          {page > 1 && <a className="a-btn ghost sm" href={link(page - 1)}>← Newer</a>}
          <span>Page {page} of {pages}</span>
          {page < pages && <a className="a-btn ghost sm" href={link(page + 1)}>Older →</a>}
        </div>
      )}
    </>
  );
}
