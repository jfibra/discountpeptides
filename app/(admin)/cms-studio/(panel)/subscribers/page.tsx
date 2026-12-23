import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/ActionButton";
import { deleteSubscriberAction, unsubscribeSubscriberAction } from "@/lib/admin/actions/engagement";
import { requireAdmin } from "@/lib/admin/auth";
import { ENGAGEMENT_PAGE, listSubscribers, type SubscriberStatus } from "@/lib/admin/engagement";

export const metadata: Metadata = { title: "Subscribers" };

const when = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") : "—");
const SOURCES: Record<string, string> = { "homepage-band": "Home page band", "first-visit-modal": "Save / alerts dialog" };

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  if (admin.role !== "owner") {
    return (
      <>
        <div className="a-head"><div><h1>Subscribers</h1></div></div>
        <p className="a-note warn">Only owners can see subscribers: the list holds people&apos;s email addresses.</p>
      </>
    );
  }
  const sp = await searchParams;
  const status = (["subscribed", "unsubscribed"].includes(sp.status || "") ? sp.status : "all") as SubscriberStatus | "all";
  const q = (sp.q || "").slice(0, 100);
  const page = Math.max(1, Number(sp.page) || 1);
  const { rows, count } = await listSubscribers({ status, q, page });
  const pages = Math.max(1, Math.ceil(count / ENGAGEMENT_PAGE));
  const link = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ status: status === "all" ? undefined : status, q: q || undefined, ...p })) if (v !== undefined && v !== "") u.set(k, String(v));
    return `${admin.base}/subscribers${u.size ? `?${u}` : ""}`;
  };
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Subscribers</h1>
          <p>Email alerts sign-ups from the site, with each person&apos;s saved peptides. Nothing is emailed from here: export the list for your email tool. Every row in the export has its own unsubscribe link to put in your emails.</p>
        </div>
        <a className="a-btn ghost" href={`${admin.base}/export/subscribers`}>Export CSV</a>
      </div>
      <form className="a-toolbar" method="get">
        <select className="a-select" name="status" defaultValue={status === "all" ? "" : status} aria-label="Status">
          <option value="">Everyone</option>
          <option value="subscribed">Subscribed</option>
          <option value="unsubscribed">Unsubscribed</option>
        </select>
        <input className="a-input" type="search" name="q" defaultValue={q} placeholder="Search email" aria-label="Search email" />
        <button className="a-btn ghost">Filter</button>
        <span className="a-muted a-small">{count} {count === 1 ? "person" : "people"}</span>
      </form>
      {rows.length ? (
        <div className="a-table-wrap">
          <table className="a-table">
            <thead>
              <tr><th>Email</th><th>Status</th><th>Saved peptides</th><th>Signed up from</th><th>Signed up (UTC)</th><th>Last change</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.status === "unsubscribed" ? "is-hidden" : ""}>
                  <td>{r.email}</td>
                  <td><span className={`a-pill ${r.status === "subscribed" ? "ok" : ""}`}>{r.status}</span></td>
                  <td className="a-small" title={r.favourites.join(", ")}>
                    {r.favourites.length ? `${r.favourites.length}: ${r.favourites.slice(0, 3).join(", ")}${r.favourites.length > 3 ? "…" : ""}` : "—"}
                  </td>
                  <td className="a-small">{SOURCES[r.source || ""] || r.source || "—"}</td>
                  <td className="a-small" style={{ whiteSpace: "nowrap" }}>{when(r.subscribed_at)}</td>
                  <td className="a-small" style={{ whiteSpace: "nowrap" }}>{r.status === "unsubscribed" ? `Unsubscribed ${when(r.unsubscribed_at)}` : when(r.updated_at)}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {r.status === "subscribed" && (
                      <ActionButton action={unsubscribeSubscriberAction.bind(null, r.id)} label="Unsubscribe" busyLabel="…" confirmText={`Unsubscribe ${r.email}?`} />
                    )}{" "}
                    <ActionButton
                      action={deleteSubscriberAction.bind(null, r.id)}
                      label="Delete"
                      busyLabel="…"
                      className="a-btn danger sm"
                      confirmText={`Delete ${r.email} completely? Use this for "please delete my data" requests. It can't be undone.`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="a-muted">{q || status !== "all" ? "No subscribers match." : "No sign-ups yet."}</p>
      )}
      {pages > 1 && (
        <div className="a-actions" style={{ marginTop: 12 }}>
          {page > 1 && <a className="a-btn ghost sm" href={link({ page: page - 1 })}>← Previous</a>}
          <span className="a-muted a-small">Page {page} of {pages}</span>
          {page < pages && <a className="a-btn ghost sm" href={link({ page: page + 1 })}>Next →</a>}
        </div>
      )}
    </>
  );
}
