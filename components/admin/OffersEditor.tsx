"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { addOffersAction, deleteOffersAction, updateOffersAction } from "@/lib/admin/actions/content";

export interface OfferView {
  id: string;
  compound_id: string;
  compound_name?: string;
  compound_slug?: string;
  vendor_id: string;
  format: string;
  size_label: string;
  amount_mg: number | null;
  price: number;
  compare_at_price: number | null;
  currency: string;
  product_url: string | null;
  promo_code: string | null;
  no_code: boolean;
  is_live: boolean;
  visible: boolean;
  last_checked_at: string | null;
  last_check_error: string | null;
}

export interface VendorOption {
  id: string;
  name: string;
  currency: string;
  allow_sales: boolean;
}

type Draft = {
  vendor_id: string;
  format: string;
  size_label: string;
  amount_mg: string;
  price: string;
  compare_at_price: string;
  product_url: string;
  promo_code: string;
  no_code: boolean;
  is_live: boolean;
  visible: boolean;
};

const SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$", NZD: "NZ$" };

function toDraft(o: OfferView): Draft {
  return {
    vendor_id: o.vendor_id,
    format: o.format,
    size_label: o.size_label,
    amount_mg: o.amount_mg == null ? "" : String(o.amount_mg),
    price: String(o.price),
    compare_at_price: o.compare_at_price == null ? "" : String(o.compare_at_price),
    product_url: o.product_url || "",
    promo_code: o.promo_code || "",
    no_code: o.no_code,
    is_live: o.is_live,
    visible: o.visible,
  };
}

function ageDays(iso: string | null): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
}

export function CheckedPill({ iso, error, staleDays }: { iso: string | null; error: string | null; staleDays: number }) {
  if (error) return <span className="a-pill bad" title={error}>Check failed</span>;
  const d = ageDays(iso);
  if (d === null) return <span className="a-pill warn">Never</span>;
  const label = d <= 0 ? "Today" : d === 1 ? "1 day ago" : `${d} days ago`;
  return <span className={`a-pill${d > staleDays ? " warn" : " ok"}`} title={new Date(iso!).toUTCString()}>{label}</span>;
}

function Messages({ ok, errors }: { ok: string | null; errors: string[] }) {
  return (
    <>
      {ok && <p className="a-note ok" role="status">{ok}</p>}
      {errors.length > 0 && (
        <div className="a-note err" role="alert">
          {errors.length === 1 ? errors[0] : (
            <>
              Some rows weren&apos;t saved:
              <ul>{errors.slice(0, 20).map((e, i) => <li key={i}>{e}</li>)}</ul>
            </>
          )}
        </div>
      )}
    </>
  );
}

export function OffersTable({
  offers,
  vendors,
  showCompound,
  staleDays,
  base,
}: {
  offers: OfferView[];
  vendors: VendorOption[];
  showCompound: boolean;
  staleDays: number;
  base: string;
}) {
  const router = useRouter();
  const vendorById = useMemo(() => new Map(vendors.map((v) => [v.id, v])), [vendors]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const dirtyIds = Object.keys(drafts);
  const pendingCount = new Set([...dirtyIds, ...checked]).size;

  function edit(o: OfferView, patch: Partial<Draft>) {
    setOk(null);
    setDrafts((d) => ({ ...d, [o.id]: { ...(d[o.id] || toDraft(o)), ...patch } }));
  }

  async function saveAll() {
    const ids = [...new Set([...dirtyIds, ...checked])];
    if (!ids.length) return;
    setBusy(true);
    setErrors([]);
    const byId = new Map(offers.map((o) => [o.id, o]));
    const patches = ids
      .filter((id) => byId.has(id))
      .map((id) => ({ id, values: drafts[id] || toDraft(byId.get(id)!), markChecked: checked.has(id) }));
    const res = await updateOffersAction(patches);
    setBusy(false);
    setErrors(res.errors);
    if (res.saved) {
      setOk(`Saved ${res.saved} offer${res.saved === 1 ? "" : "s"}. The site shows the change on the next page load.`);
      setDrafts({});
      setChecked(new Set());
      router.refresh();
    }
  }

  async function removeSelected(ids: string[]) {
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} offer${ids.length === 1 ? "" : "s"}? This can't be undone (the audit log keeps a copy).`)) return;
    setBusy(true);
    const res = await deleteOffersAction(ids);
    setBusy(false);
    if (res.error) setErrors([res.error]);
    else {
      setOk(`Deleted ${res.deleted} offer${res.deleted === 1 ? "" : "s"}.`);
      setSelected(new Set());
      setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([k]) => !ids.includes(k))));
      router.refresh();
    }
  }

  if (!offers.length) return <div className="a-table-wrap"><p className="a-empty">No offers match.</p></div>;

  return (
    <div>
      <Messages ok={ok} errors={errors} />
      <div className="a-toolbar">
        <button type="button" className="a-btn" disabled={busy || !pendingCount} onClick={saveAll}>
          {busy ? "Working…" : `Save changes${pendingCount ? ` (${pendingCount})` : ""}`}
        </button>
        {pendingCount > 0 && (
          <button type="button" className="a-btn ghost" disabled={busy} onClick={() => { setDrafts({}); setChecked(new Set()); }}>
            Discard
          </button>
        )}
        <button type="button" className="a-btn ghost" disabled={busy || !selected.size} onClick={() => setChecked((c) => new Set([...c, ...selected]))}>
          Mark selected as checked
        </button>
        <button type="button" className="a-btn danger" disabled={busy || !selected.size} onClick={() => removeSelected([...selected])}>
          Delete selected{selected.size ? ` (${selected.size})` : ""}
        </button>
        <span className="a-muted a-small">Changing a price also sets “last checked” to now.</span>
      </div>
      <div className="a-table-wrap">
        <table className="a-table">
          <thead>
            <tr>
              <th>
                <input
                  type="checkbox"
                  aria-label="Select all"
                  checked={selected.size === offers.length}
                  onChange={(e) => setSelected(e.target.checked ? new Set(offers.map((o) => o.id)) : new Set())}
                />
              </th>
              {showCompound && <th>Compound</th>}
              <th>Vendor</th>
              <th>Format</th>
              <th>Size</th>
              <th className="num">mg</th>
              <th className="num">Price</th>
              <th className="num">Was</th>
              <th>Code</th>
              <th title="Our code doesn't apply to this price">No code</th>
              <th title="Price confirmed by a live check">Live</th>
              <th>Shown</th>
              <th>Product link</th>
              <th>Last checked</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {offers.map((o) => {
              const d = drafts[o.id] || toDraft(o);
              const vendor = vendorById.get(d.vendor_id);
              const cur = vendor?.currency || o.currency;
              const dirty = Boolean(drafts[o.id]) || checked.has(o.id);
              return (
                <tr key={o.id} className={`${dirty ? "dirty" : ""}${!d.visible ? " is-hidden" : ""}`}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label="Select row"
                      checked={selected.has(o.id)}
                      onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(o.id); else n.delete(o.id); return n; })}
                    />
                  </td>
                  {showCompound && (
                    <td><a href={`${base}/compounds/${o.compound_id}`}>{o.compound_name}</a></td>
                  )}
                  <td>
                    <select className="a-cell vendor" value={d.vendor_id} onChange={(e) => edit(o, { vendor_id: e.target.value })} aria-label="Vendor">
                      {vendors.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </td>
                  <td><input className="a-cell short" value={d.format} onChange={(e) => edit(o, { format: e.target.value })} aria-label="Format" /></td>
                  <td><input className="a-cell short" value={d.size_label} onChange={(e) => edit(o, { size_label: e.target.value })} aria-label="Size" /></td>
                  <td><input className="a-cell money" style={{ width: 64 }} inputMode="decimal" value={d.amount_mg} onChange={(e) => edit(o, { amount_mg: e.target.value })} aria-label="Amount in mg" /></td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>
                    <span className="a-muted">{SYMBOL[cur] || cur}</span>
                    <input className="a-cell money" inputMode="decimal" value={d.price} onChange={(e) => edit(o, { price: e.target.value })} aria-label="Price" />
                  </td>
                  <td className="num">
                    <input
                      className="a-cell money"
                      inputMode="decimal"
                      value={d.compare_at_price}
                      placeholder="—"
                      onChange={(e) => edit(o, { compare_at_price: e.target.value })}
                      aria-label="Was price"
                      title={vendor && !vendor.allow_sales ? "This vendor doesn't have “Allow sales” on, so the site won't show a sale price." : "Compare-at price (shows the price as a sale)"}
                    />
                  </td>
                  <td><input className="a-cell short" value={d.promo_code} placeholder="vendor's" onChange={(e) => edit(o, { promo_code: e.target.value })} aria-label="Code for this offer" /></td>
                  <td><input type="checkbox" checked={d.no_code} onChange={(e) => edit(o, { no_code: e.target.checked })} aria-label="No code" /></td>
                  <td><input type="checkbox" checked={d.is_live} onChange={(e) => edit(o, { is_live: e.target.checked })} aria-label="Live" /></td>
                  <td><input type="checkbox" checked={d.visible} onChange={(e) => edit(o, { visible: e.target.checked })} aria-label="Shown on the site" /></td>
                  <td><input className="a-cell url" value={d.product_url} placeholder="https://" onChange={(e) => edit(o, { product_url: e.target.value })} aria-label="Product link" /></td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <CheckedPill iso={o.last_checked_at} error={o.last_check_error} staleDays={staleDays} />
                    {checked.has(o.id) && <span className="a-pill ok" style={{ marginLeft: 4 }}>→ now</span>}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button type="button" className="a-btn ghost sm" title="Mark as checked now" onClick={() => setChecked((c) => new Set(c).add(o.id))}>✓</button>{" "}
                    <button type="button" className="a-btn danger sm" onClick={() => removeSelected([o.id])} aria-label="Delete offer">✕</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type NewRow = Omit<Draft, "visible" | "no_code"> & { key: number };

export function BulkAddOffers({ compoundId, vendors, formats }: { compoundId: string; vendors: VendorOption[]; formats: string[] }) {
  const router = useRouter();
  const defaultFormat = formats[0] || "Vial";
  const blank = (key: number): NewRow => ({
    key, vendor_id: "", format: defaultFormat, size_label: "", amount_mg: "", price: "", compare_at_price: "", product_url: "", promo_code: "", is_live: false,
  });
  const [rows, setRows] = useState<NewRow[]>([blank(1), blank(2), blank(3)]);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const set = (key: number, patch: Partial<NewRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function submit() {
    const filled = rows.filter((r) => r.vendor_id || r.price || r.size_label);
    setBusy(true);
    setErrors([]);
    setOk(null);
    const res = await addOffersAction(
      compoundId,
      filled.map((r) => ({ ...r, key: undefined, no_code: false, visible: true }))
    );
    setBusy(false);
    if (res.errors.length) setErrors(res.errors);
    else {
      setOk(`Added ${res.added} offer${res.added === 1 ? "" : "s"}.`);
      setRows([blank(Date.now()), blank(Date.now() + 1), blank(Date.now() + 2)]);
      router.refresh();
    }
  }

  const listId = `formats-${compoundId}`;
  return (
    <div className="a-panel">
      <h2>Add offers</h2>
      <p className="a-muted a-small" style={{ marginTop: -6 }}>
        One row per vendor and size. Empty rows are ignored. The currency is the vendor&apos;s.
      </p>
      <Messages ok={ok} errors={errors} />
      <datalist id={listId}>{formats.map((f) => <option key={f} value={f} />)}</datalist>
      <div className="a-table-wrap">
        <table className="a-table">
          <thead>
            <tr>
              <th>#</th><th>Vendor</th><th>Format</th><th>Size</th><th className="num">mg</th><th className="num">Price</th><th className="num">Was</th>
              <th>Product link</th><th>Code</th><th>Live</th><th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const v = vendors.find((x) => x.id === r.vendor_id);
              return (
                <tr key={r.key}>
                  <td className="a-muted">{i + 1}</td>
                  <td>
                    <select className="a-cell vendor" value={r.vendor_id} onChange={(e) => set(r.key, { vendor_id: e.target.value })} aria-label={`Row ${i + 1} vendor`}>
                      <option value="">Choose…</option>
                      {vendors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                  </td>
                  <td><input className="a-cell short" list={listId} value={r.format} onChange={(e) => set(r.key, { format: e.target.value })} aria-label={`Row ${i + 1} format`} /></td>
                  <td><input className="a-cell short" value={r.size_label} placeholder="10mg" onChange={(e) => set(r.key, { size_label: e.target.value })} aria-label={`Row ${i + 1} size`} /></td>
                  <td><input className="a-cell money" style={{ width: 64 }} inputMode="decimal" value={r.amount_mg} placeholder="auto" onChange={(e) => set(r.key, { amount_mg: e.target.value })} aria-label={`Row ${i + 1} mg`} /></td>
                  <td className="num" style={{ whiteSpace: "nowrap" }}>
                    <span className="a-muted">{v ? SYMBOL[v.currency] || v.currency : ""}</span>
                    <input className="a-cell money" inputMode="decimal" value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} aria-label={`Row ${i + 1} price`} />
                  </td>
                  <td><input className="a-cell money" inputMode="decimal" value={r.compare_at_price} placeholder="—" onChange={(e) => set(r.key, { compare_at_price: e.target.value })} aria-label={`Row ${i + 1} was price`} /></td>
                  <td><input className="a-cell url" value={r.product_url} placeholder="https://" onChange={(e) => set(r.key, { product_url: e.target.value })} aria-label={`Row ${i + 1} product link`} /></td>
                  <td><input className="a-cell short" value={r.promo_code} placeholder="vendor's" onChange={(e) => set(r.key, { promo_code: e.target.value })} aria-label={`Row ${i + 1} code`} /></td>
                  <td><input type="checkbox" checked={r.is_live} onChange={(e) => set(r.key, { is_live: e.target.checked })} aria-label={`Row ${i + 1} live`} /></td>
                  <td><button type="button" className="a-btn ghost sm" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={`Remove row ${i + 1}`}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="a-actions" style={{ marginTop: 12 }}>
        <button type="button" className="a-btn ghost" onClick={() => setRows((rs) => [...rs, blank(Date.now())])}>+ Row</button>
        <button type="button" className="a-btn" disabled={busy} onClick={submit}>{busy ? "Adding…" : "Add offers"}</button>
      </div>
    </div>
  );
}
