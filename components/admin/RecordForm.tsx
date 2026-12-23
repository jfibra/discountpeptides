"use client";

import { useActionState, useState } from "react";
import { deleteEntityAction, saveEntityAction } from "@/lib/admin/actions/content";
import type { EntityKey, FieldDef } from "@/lib/admin/entities";
import type { FormState } from "@/lib/admin/records";
import { useSubmit } from "./useSubmit";

type Options = Record<string, { value: string; label: string }[]>;

function toInputValue(f: FieldDef, v: unknown): string {
  if (v === null || v === undefined) return "";
  switch (f.type) {
    case "list":
      return Array.isArray(v) ? v.join(", ") : String(v);
    case "json":
      return typeof v === "string" ? v : JSON.stringify(v, null, 2);
    case "datetime": {
      const d = new Date(String(v));
      return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 16);
    }
    case "date":
      return String(v).slice(0, 10);
    case "select":
      if (typeof v === "boolean") return v ? "yes" : "no";
      return String(v);
    default:
      return String(v);
  }
}

function Field({ f, value, error, locked, options }: { f: FieldDef; value: unknown; error?: string; locked: boolean; options: Options }) {
  const id = `f_${f.name}`;
  const common = { id, name: locked ? undefined : f.name, disabled: locked, "aria-invalid": error ? true : undefined } as const;
  const v = toInputValue(f, value);
  const [preview, setPreview] = useState(v);
  const wide = f.type === "textarea" || f.type === "json" || f.type === "image";
  let input: React.ReactNode;
  switch (f.type) {
    case "checkbox":
      return (
        <div className={`a-field${wide ? " wide" : ""}`}>
          <label className="a-check">
            <input type="checkbox" {...common} defaultChecked={Boolean(value)} />
            <span>{f.label}</span>
          </label>
          {f.help && <span className="a-help">{f.help}</span>}
          {error && <span className="a-err">{error}</span>}
        </div>
      );
    case "textarea":
    case "json":
      input = <textarea {...common} rows={f.rows || 4} defaultValue={v} placeholder={f.placeholder} className={f.type === "json" ? "code" : undefined} />;
      break;
    case "select":
    case "ref": {
      const opts = f.type === "ref" ? [{ value: "", label: f.required ? "Choose…" : "None" }, ...(options[f.ref!] || [])] : f.options || [];
      input = (
        <select {...common} defaultValue={v} required={f.required}>
          {opts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
      break;
    }
    case "number":
      input = <input type="number" {...common} step={f.step || "any"} defaultValue={v} placeholder={f.placeholder} />;
      break;
    case "date":
      input = <input type="date" {...common} defaultValue={v} />;
      break;
    case "datetime":
      input = <input type="datetime-local" {...common} defaultValue={v} />;
      break;
    case "url":
      input = <input type="url" {...common} defaultValue={v} placeholder={f.placeholder || "https://"} required={f.required} />;
      break;
    case "image":
      input = (
        <>
          <input type="text" {...common} defaultValue={v} placeholder="https://… or upload below" onChange={(e) => setPreview(e.target.value)} />
          {!locked && <input type="file" name={`${f.name}__file`} accept="image/png,image/jpeg,image/webp,image/gif,image/avif" aria-label={`Upload ${f.label}`} />}
          {preview && /^(https?:\/\/|\/)/.test(preview) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="a-thumb" />
          )}
        </>
      );
      break;
    default:
      input = <input type="text" {...common} defaultValue={v} placeholder={f.placeholder} required={f.required && !locked} />;
  }
  return (
    <div className={`a-field${wide ? " wide" : ""}${error ? " invalid" : ""}`}>
      <label htmlFor={id}>
        {f.label}
        {f.required && !locked ? " *" : ""}
      </label>
      {input}
      {f.help && <span className="a-help">{f.help}</span>}
      {error && <span className="a-err">{error}</span>}
    </div>
  );
}

export function RecordForm({
  entity,
  id,
  fields,
  values,
  options,
  role,
}: {
  entity: EntityKey;
  id: string | null;
  fields: FieldDef[];
  values: Record<string, unknown>;
  options: Options;
  role: "owner" | "editor";
}) {
  const [state, dispatch, pending] = useActionState<FormState, FormData>(saveEntityAction.bind(null, entity, id), {});
  const onSubmit = useSubmit(dispatch);
  const groups = new Map<string, FieldDef[]>();
  for (const f of fields) {
    const g = f.group || "";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(f);
  }
  return (
    <form action={dispatch} onSubmit={onSubmit} className="a-form" noValidate>
      {state.message && <p className={`a-note ${state.ok ? "ok" : "err"}`} role="alert">{state.message}</p>}
      {[...groups.entries()].map(([g, list]) => {
        const body = (
          <div className="a-fields">
            {list.map((f) => (
              <Field key={f.name} f={f} value={values[f.name]} error={state.errors?.[f.name]} locked={Boolean(f.readOnly || (f.ownerOnly && role !== "owner"))} options={options} />
            ))}
          </div>
        );
        return g ? (
          <fieldset key={g} className="a-fieldset">
            <legend>{g}</legend>
            {body}
          </fieldset>
        ) : (
          <div key="main" className="a-panel" style={{ marginBottom: 0 }}>
            {body}
          </div>
        );
      })}
      <div className="a-actions">
        <button className="a-btn" disabled={pending}>
          {pending ? "Saving…" : id ? "Save changes" : "Create"}
        </button>
      </div>
    </form>
  );
}

export function DeleteRecordButton({ entity, id, confirmText }: { entity: EntityKey; id: string; confirmText: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="a-actions">
      <button
        type="button"
        className="a-btn danger"
        disabled={busy}
        onClick={async () => {
          if (!window.confirm(confirmText)) return;
          setBusy(true);
          const res = await deleteEntityAction(entity, id);
          setBusy(false);
          if (res?.message) setError(res.message);
        }}
      >
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error && <span className="a-err">{error}</span>}
    </span>
  );
}
