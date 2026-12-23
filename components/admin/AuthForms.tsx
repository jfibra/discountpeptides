"use client";

import { useActionState, useEffect, useState } from "react";
import { forgotPasswordAction, loginAction, mfaVerifyAction, setPasswordAction } from "@/lib/admin/actions/auth";
import { PASSWORD_RULES, passwordProblem } from "@/lib/admin/password";
import type { FormState } from "@/lib/admin/records";
import { SignOutButton } from "./SignOutButton";
import { useSubmit } from "./useSubmit";

type State = FormState & { next?: string };

/** After a sign-in step the session cookie changed: load the next page in full. */
function useFollow(state: State) {
  useEffect(() => {
    if (state.ok && state.next) window.location.assign(state.next);
  }, [state]);
}

function Note({ state }: { state: State }) {
  if (!state.message) return null;
  return <p className={`a-note ${state.ok ? "ok" : "err"}`} role={state.ok ? "status" : "alert"}>{state.message}</p>;
}

function FieldError({ state, name }: { state: FormState; name: string }) {
  const e = state.errors?.[name];
  return e ? <span className="a-err" role="alert">{e}</span> : null;
}

export function LoginForm({ base }: { base: string }) {
  const [state, action, pending] = useActionState<State, FormData>(loginAction, {});
  useFollow(state);
  const onSubmit = useSubmit(action);
  return (
    <form action={action} onSubmit={onSubmit} className="a-form">
      <Note state={state} />
      <div className="a-field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </div>
      <div className="a-field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <button className="a-btn" disabled={pending}>{pending || (state.ok && state.next) ? "Signing in…" : "Sign in"}</button>
      <p className="a-auth-foot"><a href={`${base}/forgot-password`}>Forgot your password?</a></p>
    </form>
  );
}

export function ForgotForm({ base }: { base: string }) {
  const [state, action, pending] = useActionState(forgotPasswordAction, {});
  const onSubmit = useSubmit(action);
  return (
    <form action={action} onSubmit={onSubmit} className="a-form">
      <Note state={state} />
      <div className="a-field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required autoFocus />
      </div>
      <button className="a-btn" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</button>
      <p className="a-auth-foot"><a href={`${base}/login`}>Back to sign in</a></p>
    </form>
  );
}

export function SetPasswordForm() {
  const [state, action, pending] = useActionState<State, FormData>(setPasswordAction, {});
  useFollow(state);
  const onSubmit = useSubmit(action);
  const [pw, setPw] = useState("");
  const hint = pw ? passwordProblem(pw) : null;
  return (
    <form action={action} onSubmit={onSubmit} className="a-form">
      <Note state={state} />
      <div className={`a-field${state.errors?.password ? " invalid" : ""}`}>
        <label htmlFor="password">New password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
        <span className="a-help">{hint || (pw ? "Looks good." : PASSWORD_RULES)}</span>
        <FieldError state={state} name="password" />
      </div>
      <div className={`a-field${state.errors?.confirm ? " invalid" : ""}`}>
        <label htmlFor="confirm">Repeat it</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        <FieldError state={state} name="confirm" />
      </div>
      <button className="a-btn" disabled={pending}>{pending ? "Saving…" : "Save password"}</button>
    </form>
  );
}

export function MfaForm() {
  const [state, action, pending] = useActionState<State, FormData>(mfaVerifyAction, {});
  useFollow(state);
  const onSubmit = useSubmit(action);
  return (
    <>
      <form action={action} onSubmit={onSubmit} className="a-form">
        <Note state={state} />
        <div className={`a-field${state.errors?.code ? " invalid" : ""}`}>
          <label htmlFor="code">6-digit code</label>
          <input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
          <FieldError state={state} name="code" />
        </div>
        <button className="a-btn" disabled={pending}>{pending ? "Checking…" : "Continue"}</button>
      </form>
      <p className="a-auth-foot">
        <SignOutButton className="a-link-btn" />
      </p>
    </>
  );
}
