import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/auth";
import { engagementStats } from "@/lib/admin/engagement";
import { dashboardStats } from "@/lib/admin/queries";
import { getCmsCatalog } from "@/lib/cms/site-data";

export const metadata: Metadata = { title: "Dashboard" };

const DAY_CHOICES = [3, 7, 14, 30];

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const days = DAY_CHOICES.includes(Number(sp.days)) ? Number(sp.days) : 7;
  const [s, cms, e] = await Promise.all([dashboardStats(days), getCmsCatalog(), engagementStats()]);
  const b = admin.base;
  const c = s.counts;
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Dashboard</h1>
          <p>
            Public site reads from:{" "}
            {cms ? (
              <span className="a-pill ok">Supabase · {cms.DATA.included.reduce((n, i) => n + Object.keys(i.prices).length, 0)} prices shown</span>
            ) : (
              <span className="a-pill warn">Built-in JSON (Supabase not configured or not reachable)</span>
            )}
          </p>
        </div>
      </div>
      {sp.password === "set" && <p className="a-note ok">Your password is set. You can turn on two-step sign-in under My account.</p>}

      <div className="a-grid">
        <a className="a-stat" href={`${b}/compounds`}><b>{c.compounds}</b><span>compounds{c.compoundsHidden ? ` · ${c.compoundsHidden} hidden` : ""}</span></a>
        <a className="a-stat" href={`${b}/vendors`}><b>{c.vendors}</b><span>vendors{c.vendorsHidden ? ` · ${c.vendorsHidden} hidden` : ""}</span></a>
        <a className="a-stat" href={`${b}/offers`}><b>{c.offers - c.offersHidden}</b><span>offers shown · {c.offersHidden} hidden</span></a>
        <a className="a-stat" href={`${b}/offers?status=live`}><b>{c.offersLive}</b><span>offers with a live-checked price</span></a>
        <a className="a-stat" href={`${b}/categories`}><b>{c.categories}</b><span>categories</span></a>
        <a className="a-stat" href={`${b}/sales`}><b>{c.salesActive}</b><span>sales banners not yet ended</span></a>
        <a className={`a-stat${s.stale ? " warn" : ""}`} href={`${b}/offers?status=stale&days=${days}`}><b>{s.stale}</b><span>stale prices (not checked in {days} days)</span></a>
        <a className={`a-stat${s.failed + s.noLink ? " bad" : ""}`} href={`${b}/offers?status=errors`}><b>{s.failed + s.noLink}</b><span>broken links ({s.failed} failed checks · {s.noLink} missing)</span></a>
      </div>

      <div className="a-toolbar">
        <span className="a-muted">Stale after:</span>
        {DAY_CHOICES.map((d) => (
          <a key={d} className={`a-btn sm ${d === days ? "" : "ghost"}`} href={`${b}?days=${d}`}>{d} days</a>
        ))}
      </div>

      <div className="a-two">
        <section className="a-panel">
          <h2>Broken links</h2>
          <p className="a-muted a-small" style={{ marginTop: -6 }}>
            Offers whose last price check failed or that have no product link. {s.hiddenByCheck} of them are hidden from the site until fixed.
          </p>
          {s.broken.length ? (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead><tr><th>Offer</th><th>Problem</th><th>Shown</th></tr></thead>
                <tbody>
                  {s.broken.map((o) => (
                    <tr key={o.id}>
                      <td><a href={`${b}/compounds/${o.compound_id}`}>{o.compounds?.name}</a> · {o.vendors?.name} · {o.size_label}</td>
                      <td className="a-small">{o.last_check_error || "No product link"}</td>
                      <td>{o.visible ? <span className="a-pill ok">Yes</span> : <span className="a-pill">No</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="a-muted">None.</p>}
          {s.vendorsNoSite.length > 0 && (
            <p className="a-small a-muted">Vendors without a website: {s.vendorsNoSite.map((v) => v.name).join(", ")}</p>
          )}
          <p style={{ marginTop: 10 }}><a href={`${b}/offers?status=errors`}>See all →</a></p>
        </section>

        <section className="a-panel">
          <h2>Recent changes</h2>
          {s.recent.length ? (
            <div className="a-table-wrap">
              <table className="a-table">
                <thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead>
                <tbody>
                  {s.recent.map((r) => (
                    <tr key={r.id}>
                      <td className="a-small" style={{ whiteSpace: "nowrap" }}>{new Date(r.at).toISOString().slice(0, 16).replace("T", " ")}</td>
                      <td className="a-small">{r.actor_email}</td>
                      <td className="a-small">{r.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="a-muted">No changes yet.</p>}
          <p style={{ marginTop: 10 }}><a href={`${b}/audit`}>Audit log →</a></p>
        </section>
      </div>

      <section className="a-panel">
        <h2>Email alerts, reviews and clicks</h2>
        <div className="a-grid" style={{ marginBottom: 0 }}>
          {admin.role === "owner" ? (
            <a className="a-stat" href={`${b}/subscribers`}><b>{e.subscribed}</b><span>subscribed · {e.newWeek} new this week{e.unsubscribed ? ` · ${e.unsubscribed} unsubscribed` : ""}</span></a>
          ) : (
            <div className="a-stat"><b>{e.subscribed}</b><span>subscribed · {e.newWeek} new this week</span></div>
          )}
          <a className={`a-stat${e.pendingReviews ? " warn" : ""}`} href={`${b}/reviews`}><b>{e.pendingReviews}</b><span>reviews waiting · {e.approvedReviews} approved</span></a>
          <a className="a-stat" href={`${b}/clicks?days=7`}><b>{e.clicksWeek}</b><span>vendor click-throughs in the last 7 days</span></a>
        </div>
      </section>
    </>
  );
}
