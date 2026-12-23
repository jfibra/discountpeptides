"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { changePasswordAction, mfaEnrollStartAction, mfaEnrollVerifyAction, mfaRemoveAction } from "@/lib/admin/actions/admins";
import { PASSWORD_RULES } from "@/lib/admin/password";
import { useSubmit } from "./useSubmit";

export function ChangePasswordForm() {
  const [state, dispatch, pending] = useActionState(changePasswordAction, {});
  const onSubmit = useSubmit(dispatch);
  const err = (k: string) => state.errors?.[k] && <span className="a-err">{state.errors[k]}</span>;
  return (
    <form action={dispatch} onSubmit={onSubmit} className="a-form" key={state.ok ? "done" : "form"}>
      {state.message && <p className={`a-note ${state.ok ? "ok" : "err"}`} role="status">{state.message}</p>}
      <div className="a-fields">
        <div className={`a-field${state.errors?.current ? " invalid" : ""}`}>
          <label htmlFor="current">Current password</label>
          <input id="current" name="current" type="password" autoComplete="current-password" required />
          {err("current")}
        </div>
        <div className={`a-field${state.errors?.password ? " invalid" : ""}`}>
          <label htmlFor="password">New password</label>
          <input id="password" name="password" type="password" autoComplete="new-password" required />
          <span className="a-help">{PASSWORD_RULES}</span>
          {err("password")}
        </div>
        <div className={`a-field${state.errors?.confirm ? " invalid" : ""}`}>
          <label htmlFor="confirm">Repeat new password</label>
          <input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
          {err("confirm")}
        </div>
      </div>
      <div className="a-actions"><button className="a-btn" disabled={pending}>{pending ? "Saving…" : "Change password"}</button></div>
    </form>
  );
}

export function MfaSetup({ factorId, aal }: { factorId: string | null; aal: "aal1" | "aal2" }) {
  const router = useRouter();
  const [enroll, setEnroll] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (factorId) {
    return (
      <div>
        <p><span className="a-pill ok">On</span> You&apos;re asked for a code from your authenticator app at every sign-in.</p>
        {msg && <p className={`a-note ${msg.ok ? "ok" : "err"}`}>{msg.text}</p>}
        <button
          type="button"
          className="a-btn danger"
          disabled={busy || aal !== "aal2"}
          onClick={async () => {
            if (!window.confirm("Turn off two-step sign-in?")) return;
            setBusy(true);
            const res = await mfaRemoveAction(factorId);
            setBusy(false);
            setMsg({ ok: Boolean(res.ok), text: res.message || "" });
            router.refresh();
          }}
        >
          Turn off
        </button>
      </div>
    );
  }
  if (!enroll) {
    return (
      <div>
        <p className="a-muted">Add a second step at sign-in: a 6-digit code from an authenticator app (Google Authenticator, 1Password, Authy…).</p>
        {msg && <p className={`a-note ${msg.ok ? "ok" : "err"}`}>{msg.text}</p>}
        <button
          type="button"
          className="a-btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await mfaEnrollStartAction();
            setBusy(false);
            if (res.error || !res.factorId) setMsg({ ok: false, text: res.error || "Couldn't start setup." });
            else setEnroll({ factorId: res.factorId, qr: res.qr!, secret: res.secret! });
          }}
        >
          {busy ? "Starting…" : "Turn on two-step sign-in"}
        </button>
      </div>
    );
  }
  return (
    <div className="a-form">
      <p>1. Scan this QR code with your authenticator app, or enter the key by hand.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="a-qr" src={enroll.qr} alt="QR code for your authenticator app" />
      <p className="a-small">Key: <code>{enroll.secret}</code></p>
      <div className="a-field" style={{ maxWidth: 240 }}>
        <label htmlFor="totp">2. Enter the 6-digit code it shows</label>
        <input id="totp" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      {msg && <p className={`a-note ${msg.ok ? "ok" : "err"}`}>{msg.text}</p>}
      <div className="a-actions">
        <button
          type="button"
          className="a-btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const res = await mfaEnrollVerifyAction(enroll.factorId, code);
            setBusy(false);
            if (res.ok) {
              setMsg({ ok: true, text: res.message || "On." });
              setEnroll(null);
              router.refresh();
            } else setMsg({ ok: false, text: res.errors?.code || res.message || "That didn't work." });
          }}
        >
          Verify and turn on
        </button>
        <button type="button" className="a-btn ghost" onClick={() => setEnroll(null)}>Cancel</button>
      </div>
    </div>
  );
}
