"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { deleteMediaAction, uploadMediaAction } from "@/lib/admin/actions/content";
import { useSubmit } from "./useSubmit";

export function MediaUpload() {
  const router = useRouter();
  const [state, dispatch, pending] = useActionState(uploadMediaAction, {});
  const onSubmit = useSubmit(dispatch);
  useEffect(() => {
    if (state.url) router.refresh();
  }, [state.url, router]);
  return (
    <form action={dispatch} onSubmit={onSubmit} className="a-toolbar">
      <input type="file" name="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" required aria-label="Image" />
      <button className="a-btn" disabled={pending}>{pending ? "Uploading…" : "Upload"}</button>
      {state.message && <span className={state.ok ? "a-pill ok" : "a-err"}>{state.message}</span>}
      {state.url && <CopyUrl url={state.url} />}
    </form>
  );
}

export function CopyUrl({ url }: { url: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="a-btn ghost sm" onClick={async () => { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      {done ? "Copied" : "Copy URL"}
    </button>
  );
}

export function MediaDelete({ path }: { path: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="a-btn danger sm"
      disabled={busy}
      onClick={async () => {
        if (!window.confirm("Delete this image? Pages using its URL will show a broken image.")) return;
        setBusy(true);
        const res = await deleteMediaAction(path);
        setBusy(false);
        if (res.message) window.alert(res.message);
        else router.refresh();
      }}
    >
      Delete
    </button>
  );
}
