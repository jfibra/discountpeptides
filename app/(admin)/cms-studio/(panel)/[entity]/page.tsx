import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/auth";
import { ENTITIES, isEntityKey } from "@/lib/admin/entities";
import { fetchAll } from "@/lib/admin/queries";
import { refOptions } from "@/lib/admin/records";
import { serviceClient } from "@/lib/supabase/service";

type Props = { params: Promise<{ entity: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { entity } = await params;
  return { title: isEntityKey(entity) ? ENTITIES[entity].label : "Not found" };
}

const PAGE = 50;

export default async function EntityList({ params, searchParams }: Props) {
  const { entity } = await params;
  if (!isEntityKey(entity)) notFound();
  const admin = await requireAdmin();
  const def = ENTITIES[entity];
  const sp = await searchParams;
  const q = (sp.q || "").replace(/[%_,()*"\\]/g, " ").trim().slice(0, 100);
  const page = Math.max(1, Number(sp.page) || 1);
  const db = serviceClient();

  let query = db.from(def.table).select("*", { count: "exact" });
  if (q) query = query.or(def.search.map((f) => `${f}.ilike.%${q}%`).join(","));
  for (const o of def.orderBy) query = query.order(o.column, { ascending: o.ascending, nullsFirst: false });
  const [{ data: rows, count }, opts] = await Promise.all([
    query.order("id").range((page - 1) * PAGE, page * PAGE - 1),
    def.listColumns.some((c) => c.type === "ref") ? refOptions() : null,
  ]);
  const refName = (col: string, id: unknown) => {
    const field = def.fields.find((f) => f.name === col);
    return opts && field?.ref ? opts[field.ref].find((o) => o.value === id)?.label || "—" : "—";
  };

  // Offer counts for the compounds or vendors on this page.
  let offerCounts: Map<string, { shown: number; total: number }> | null = null;
  if ((entity === "compounds" || entity === "vendors") && rows?.length) {
    const col = entity === "compounds" ? "compound_id" : "vendor_id";
    const ids = rows.map((r) => String(r.id));
    const all = await fetchAll<Record<string, unknown>>((from, to) => db.from("offers").select(`${col},visible`).in(col, ids).order("id").range(from, to));
    offerCounts = new Map();
    for (const r of all) {
      const k = String(r[col]);
      const c = offerCounts.get(k) || { shown: 0, total: 0 };
      c.total++;
      if (r.visible) c.shown++;
      offerCounts.set(k, c);
    }
  }
  const pages = Math.max(1, Math.ceil((count || 0) / PAGE));
  const link = (p: number) => `${admin.base}/${entity}?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;

  return (
    <>
      <div className="a-head">
        <div>
          <h1>{def.label}</h1>
          {def.intro && <p>{def.intro}</p>}
        </div>
        <div className="a-actions">
          <a className="a-btn ghost" href={`${admin.base}/export/${entity}`}>Export CSV</a>
          <a className="a-btn" href={`${admin.base}/${entity}/new`}>New {def.singular}</a>
        </div>
      </div>
      {sp.deleted && <p className="a-note ok">Deleted.</p>}
      <form className="a-toolbar" method="get">
        <input className="a-input" type="search" name="q" defaultValue={q} placeholder={`Search ${def.label.toLowerCase()}`} aria-label="Search" />
        <button className="a-btn ghost">Search</button>
        {q && <a href={`${admin.base}/${entity}`}>Clear</a>}
        <span className="a-muted a-small">{count ?? 0} total</span>
      </form>
      <div className="a-table-wrap">
        <table className="a-table">
          <thead>
            <tr>
              {def.listColumns.map((c) => <th key={c.name}>{c.label}</th>)}
              {offerCounts && <th className="num">Offers shown</th>}
            </tr>
          </thead>
          <tbody>
            {(rows || []).map((r) => (
              <tr key={String(r.id)} className={r.visible === false || r.enabled === false ? "is-hidden" : ""}>
                {def.listColumns.map((c, i) => {
                  const v = r[c.name];
                  let cell: React.ReactNode;
                  if (c.type === "bool") cell = v ? <span className="a-pill ok">Yes</span> : <span className="a-pill">No</span>;
                  else if (c.type === "ref") cell = refName(c.name, v);
                  else if (c.type === "date") cell = v ? String(v).slice(0, 10) : "—";
                  else cell = v === null || v === undefined || v === "" ? "—" : String(v);
                  return (
                    <td key={c.name}>
                      {i === 0 ? <a className="row-link" href={`${admin.base}/${entity}/${r.id}`}>{cell}</a> : cell}
                    </td>
                  );
                })}
                {offerCounts && (
                  <td className="num">
                    {offerCounts.get(String(r.id))?.shown ?? 0}
                    <span className="a-muted"> / {offerCounts.get(String(r.id))?.total ?? 0}</span>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows?.length && <p className="a-empty">Nothing here yet.</p>}
      </div>
      {pages > 1 && (
        <div className="a-pager">
          {page > 1 && <a className="a-btn ghost sm" href={link(page - 1)}>← Previous</a>}
          <span>Page {page} of {pages}</span>
          {page < pages && <a className="a-btn ghost sm" href={link(page + 1)}>Next →</a>}
        </div>
      )}
    </>
  );
}
