"use client";

import { useActionState, useState } from "react";
import { saveCopyAction } from "@/lib/admin/actions/content";
import type { FormState } from "@/lib/admin/records";
import { useSubmit } from "./useSubmit";

export function CopyForm({
  copyKey,
  format,
  content,
  enabled,
}: {
  copyKey: string;
  format: "html" | "text" | "json";
  content: string;
  enabled: boolean;
}) {
  const [state, dispatch, pending] = useActionState<FormState & { content?: string; savedAt?: number }, FormData>(saveCopyAction.bind(null, copyKey), {});
  const onSubmit = useSubmit(dispatch);
  const initialItems: { title: string; body: string }[] = format === "json" ? (() => { try { return JSON.parse(content); } catch { return []; } })() : [];
  const [items, setItems] = useState(initialItems);
  const [html, setHtml] = useState(content);
  const [preview, setPreview] = useState(false);
  return (
    <form action={dispatch} onSubmit={onSubmit} className="a-form">
      {state.message && <p className={`a-note ${state.ok ? "ok" : "err"}`} role="status">{state.message}</p>}
      <div className="a-panel" style={{ marginBottom: 0 }}>
        <label className="a-check" style={{ marginBottom: 12 }}>
          <input type="checkbox" name="enabled" defaultChecked={enabled} />
          <span>Use this text on the site (untick to show the built-in text)</span>
        </label>
        {format === "json" ? (
          <div className="a-fields">
            {items.map((it, i) => (
              <div key={i} className={`a-field wide${state.errors?.[`item_${i}`] ? " invalid" : ""}`}>
                <label htmlFor={`title_${i}`}>Item {i + 1}</label>
                <input id={`title_${i}`} name={`title_${i}`} type="text" value={it.title} placeholder="Title" onChange={(e) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                <textarea name={`body_${i}`} rows={3} value={it.body} placeholder="Text" onChange={(e) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))} />
                <span className="a-actions">
                  <button type="button" className="a-btn ghost sm" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}>Remove</button>
                  {i > 0 && <button type="button" className="a-btn ghost sm" onClick={() => setItems((xs) => { const n = [...xs]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}>Move up</button>}
                </span>
                {state.errors?.[`item_${i}`] && <span className="a-err">{state.errors[`item_${i}`]}</span>}
              </div>
            ))}
            <div className="a-field wide">
              <button type="button" className="a-btn ghost" onClick={() => setItems((xs) => [...xs, { title: "", body: "" }])}>+ Add item</button>
            </div>
          </div>
        ) : format === "text" ? (
          <div className={`a-field${state.errors?.content ? " invalid" : ""}`}>
            <label htmlFor="content">Text</label>
            <input id="content" name="content" type="text" defaultValue={content} />
            {state.errors?.content && <span className="a-err">{state.errors.content}</span>}
          </div>
        ) : (
          <div className={`a-field${state.errors?.content ? " invalid" : ""}`}>
            <label htmlFor="content">HTML</label>
            {/* Remounts after each save to show the stored (cleaned) HTML. */}
            <textarea
              key={state.savedAt ?? "initial"}
              id="content"
              name="content"
              className="code"
              rows={Math.min(30, Math.max(6, (state.content ?? content).split("\n").length + 2))}
              defaultValue={state.content ?? content}
              onChange={(e) => setHtml(e.target.value)}
            />
            <span className="a-help">
              Allowed: headings, paragraphs, lists, links, bold/italic, and div/span/section with classes. Scripts, styles and embeds are removed when you save.
            </span>
            {state.errors?.content && <span className="a-err">{state.errors.content}</span>}
            <button type="button" className="a-link-btn" style={{ alignSelf: "flex-start" }} onClick={() => setPreview((p) => !p)}>
              {preview ? "Hide preview" : "Show text preview"}
            </button>
            {preview && (
              <iframe
                title="Preview"
                sandbox=""
                srcDoc={`<!doctype html><meta charset="utf-8"><body style="font:14px/1.5 system-ui;padding:12px;color:#123">${html}</body>`}
                style={{ width: "100%", minHeight: 220, border: "1px solid #dfe7e3", borderRadius: 8, background: "#fff" }}
              />
            )}
          </div>
        )}
      </div>
      <div className="a-actions"><button className="a-btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button></div>
    </form>
  );
}
