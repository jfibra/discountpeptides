"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { importOffersCsvAction } from "@/lib/admin/actions/content";
import { useSubmit } from "./useSubmit";

export function CsvImport() {
  const router = useRouter();
  const [state, dispatch, pending] = useActionState(importOffersCsvAction, null);
  const onSubmit = useSubmit(dispatch);
  const r = state?.result;
  useEffect(() => {
    if (r && !r.dryRun && !r.errors.length) router.refresh();
  }, [r, router]);
  return (
    <form action={dispatch} onSubmit={onSubmit} className="a-form">
      <div className="a-fields">
        <div className="a-field">
          <label htmlFor="csv">CSV file</label>
          <input id="csv" name="file" type="file" accept=".csv,text/csv" required />
          <span className="a-help">
            Columns: id, compound, vendor, format, size, amount_mg, price, compare_at_price, product_url, promo_code, no_code, is_live, visible, last_checked_at, delete.
            Rows match on id, or else on compound + vendor + format + size. Blank cells keep the stored value; “-” clears it; delete=yes removes the offer.
          </span>
        </div>
        <div className="a-field">
          <span className="a-label">Mode</span>
          <label className="a-check"><input type="checkbox" name="apply" /> <span>Apply the changes (leave unticked to preview)</span></label>
        </div>
      </div>
      <div className="a-actions"><button className="a-btn" disabled={pending}>{pending ? "Reading…" : "Import"}</button></div>
      {state?.message && <p className="a-note err">{state.message}</p>}
      {r && (
        <div className={`a-note ${r.errors.length ? "err" : "ok"}`} role="status">
          {r.dryRun && !r.errors.length ? "Preview (nothing saved): " : r.errors.length ? "" : "Imported: "}
          {r.rows} rows · {r.added} to add · {r.updated} to update · {r.deleted} to delete · {r.unchanged} unchanged
          {r.errors.length > 0 && <ul>{r.errors.slice(0, 25).map((e, i) => <li key={i}>{e}</li>)}</ul>}
          {r.errors.length > 25 && <p>…and {r.errors.length - 25} more.</p>}
        </div>
      )}
    </form>
  );
}
