"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { inviteAdminAction, removeAdminAction, setAdminRoleAction } from "@/lib/admin/actions/admins";
import { useSubmit } from "./useSubmit";

export function InviteForm() {
  const router = useRouter();
  const [state, dispatch, pending] = useActionState(async (prev: Awaited<ReturnType<typeof inviteAdminAction>>, fd: FormData) => {
    const res = await inviteAdminAction(prev, fd);
    if (res.ok) router.refresh();
    return res;
  }, {});
  const onSubmit = useSubmit(dispatch);
  return (
    <form action={dispatch} onSubmit={onSubmit} className="a-form">
      <div className="a-fields">
        <div className={`a-field${state.errors?.email ? " invalid" : ""}`}>
          <label htmlFor="inv-email">Email</label>
          <input id="inv-email" name="email" type="email" required />
          {state.errors?.email && <span className="a-err">{state.errors.email}</span>}
        </div>
        <div className="a-field">
          <label htmlFor="inv-role">Role</label>
          <select id="inv-role" name="role" defaultValue="editor">
            <option value="editor">Editor: content, prices, copy, SEO</option>
            <option value="owner">Owner: also affiliate codes and admins</option>
          </select>
        </div>
      </div>
      <div className="a-actions"><button className="a-btn" disabled={pending}>{pending ? "Inviting…" : "Send invite"}</button></div>
      {state.message && <div className={`a-note ${state.ok ? "ok" : "err"}`} role="status">{state.message}</div>}
      {state.link && (
        <div className="a-field">
          <label htmlFor="inv-link">One-time sign-in link</label>
          <textarea id="inv-link" className="code" readOnly rows={3} value={state.link} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </form>
  );
}

export function AdminRow({ userId, role, isSelf }: { userId: string; role: "owner" | "editor"; isSelf: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function run(fn: () => Promise<{ message?: string; ok?: boolean }>) {
    setBusy(true);
    setErr(null);
    const res = await fn();
    setBusy(false);
    if (res.message && !res.ok) setErr(res.message);
    router.refresh();
  }
  return (
    <span className="a-actions">
      <select
        className="a-select"
        style={{ width: "auto", padding: "4px 8px" }}
        value={role}
        disabled={busy}
        aria-label="Role"
        onChange={(e) => run(() => setAdminRoleAction(userId, e.target.value))}
      >
        <option value="owner">owner</option>
        <option value="editor">editor</option>
      </select>
      {!isSelf && (
        <button
          type="button"
          className="a-btn danger sm"
          disabled={busy}
          onClick={() => window.confirm("Remove this admin? Their login is deleted and they lose access immediately.") && run(() => removeAdminAction(userId))}
        >
          Remove
        </button>
      )}
      {err && <span className="a-err">{err}</span>}
    </span>
  );
}
