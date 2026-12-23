import type { Metadata } from "next";
import { CsvImport } from "@/components/admin/CsvImport";
import { OffersTable } from "@/components/admin/OffersEditor";
import { requireAdmin } from "@/lib/admin/auth";
import { loadOffers, vendorOptions, type OfferStatus } from "@/lib/admin/queries";
import { refOptions } from "@/lib/admin/records";

export const metadata: Metadata = { title: "Offers" };

const PAGE = 100;
const STATUSES: [OfferStatus, string][] = [
  ["all", "All"],
  ["stale", "Stale"],
  ["errors", "Broken links"],
  ["hidden", "Hidden"],
  ["live", "Live-checked"],
];

export default async function OffersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = (STATUSES.find(([s]) => s === sp.status)?.[0] || "all") as OfferStatus;
  const days = [3, 7, 14, 30].includes(Number(sp.days)) ? Number(sp.days) : 7;
  const uuidRe = /^[0-9a-f-]{36}$/i;
  const compoundId = sp.compound && uuidRe.test(sp.compound) ? sp.compound : undefined;
  const vendorId = sp.vendor && uuidRe.test(sp.vendor) ? sp.vendor : undefined;
  const q = (sp.q || "").slice(0, 80);
  const page = Math.max(1, Number(sp.page) || 1);

  const [all, vendors, opts] = await Promise.all([
    loadOffers({ compoundId, vendorId, q, status, staleDays: days }),
    vendorOptions(),
    refOptions(),
  ]);
  const pages = Math.max(1, Math.ceil(all.length / PAGE));
  const rows = all.slice((page - 1) * PAGE, page * PAGE);
  const params = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    const merged = { status, days, compound: compoundId, vendor: vendorId, q, ...p };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && !(k === "status" && v === "all") && !(k === "days" && v === 7)) u.set(k, String(v));
    return `${admin.base}/offers?${u}`;
  };
  const exportQs = new URLSearchParams(Object.entries({ status, days: String(days), compound: compoundId, vendor: vendorId, q }).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <div className="a-head">
        <div>
          <h1>Offers</h1>
          <p>Every price on the site: one row per compound, vendor, format and size. Edit cells, then save. Add offers for a compound on its page.</p>
        </div>
        <div className="a-actions">
          <a className="a-btn ghost" href={`${admin.base}/export/offers?${exportQs}`}>Export CSV</a>
        </div>
      </div>
      <div className="a-toolbar">
        {STATUSES.map(([s, label]) => (
          <a key={s} className={`a-btn sm ${s === status ? "" : "ghost"}`} href={params({ status: s, page: undefined })}>{label}</a>
        ))}
      </div>
      <form className="a-toolbar" method="get">
        {status !== "all" && <input type="hidden" name="status" value={status} />}
        {status === "stale" && (
          <select className="a-select" name="days" defaultValue={String(days)} aria-label="Stale after">
            {[3, 7, 14, 30].map((d) => <option key={d} value={d}>Not checked in {d} days</option>)}
          </select>
        )}
        <select className="a-select" name="compound" defaultValue={compoundId || ""} aria-label="Compound">
          <option value="">All compounds</option>
          {opts.compounds.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select className="a-select" name="vendor" defaultValue={vendorId || ""} aria-label="Vendor">
          <option value="">All vendors</option>
          {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
        <input className="a-input" type="search" name="q" defaultValue={q} placeholder="Compound name contains…" aria-label="Search compounds" />
        <button className="a-btn ghost">Filter</button>
        <span className="a-muted a-small">{all.length} offers</span>
      </form>
      <OffersTable offers={rows} vendors={vendors} showCompound staleDays={days} base={admin.base} />
      {pages > 1 && (
        <div className="a-pager">
          {page > 1 && <a className="a-btn ghost sm" href={params({ page: page - 1 })}>← Previous</a>}
          <span>Page {page} of {pages}</span>
          {page < pages && <a className="a-btn ghost sm" href={params({ page: page + 1 })}>Next →</a>}
        </div>
      )}
      <section className="a-panel" style={{ marginTop: 20 }}>
        <h2>Import from CSV</h2>
        <CsvImport />
      </section>
    </>
  );
}
