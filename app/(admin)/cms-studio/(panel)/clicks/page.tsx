import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/auth";
import { clickReport } from "@/lib/admin/engagement";

export const metadata: Metadata = { title: "Clicks" };

const PERIODS = [7, 30, 90, 365];

function Table({ title, head, rows }: { title: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <section className="a-panel">
      <h2>{title}</h2>
      {rows.length ? (
        <div className="a-table-wrap">
          <table className="a-table">
            <thead><tr>{head.map((h, i) => <th key={h} className={i === head.length - 1 ? "num" : ""}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} className={j === r.length - 1 ? "num" : ""}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="a-muted" style={{ margin: 0 }}>No clicks in this period.</p>}
    </section>
  );
}

export default async function ClicksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const r = await clickReport(days);
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Clicks</h1>
          <p>Click-throughs to vendors, counted per day, vendor and compound (who clicked isn&apos;t recorded). The site&apos;s &ldquo;Popular here&rdquo; badges use the last 90 days. &ldquo;Suppliers page&rdquo; means a click on the Suppliers directory.</p>
        </div>
        <a className="a-btn ghost" href={`${admin.base}/export/clicks?days=${days}`}>Export CSV</a>
      </div>
      <div className="a-toolbar">
        <span className="a-muted">Period:</span>
        {PERIODS.map((d) => <a key={d} className={`a-btn sm ${d === days ? "" : "ghost"}`} href={`${admin.base}/clicks?days=${d}`}>{d} days</a>)}
        <span className="a-muted a-small">{r.total} click{r.total === 1 ? "" : "s"} since {r.since}</span>
      </div>
      <div className="a-two">
        <Table title="By vendor" head={["Vendor", "Clicks"]} rows={r.byVendor.map((x) => [x.name, x.clicks])} />
        <Table title="By compound" head={["Compound", "Clicks"]} rows={r.byCompound.slice(0, 50).map((x) => [x.name, x.clicks])} />
      </div>
      <Table title="Vendor and compound (top 100)" head={["Compound", "Vendor", "Clicks"]} rows={r.pairs.slice(0, 100).map((x) => [x.peptide, x.vendor, x.clicks])} />
    </>
  );
}
