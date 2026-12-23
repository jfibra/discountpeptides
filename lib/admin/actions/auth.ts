"use server";

import { adminBase } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serviceClient } from "@/lib/supabase/service";
import { requestOrigin, requireAdminAction, viaAdminPath } from "../auth";
import { writeAudit } from "../audit";
import { passwordProblem } from "../password";
import { isRateLimited, recordAttempt } from "../rate-limit";
import type { FormState as BaseState } from "../records";

type FormState = BaseState & { next?: string };

const GENERIC_LOGIN = "Sign-in failed. Check your email and password, or try again in a few minutes.";

function emailOf(fd: FormData): string {
  return String(fd.get("email") || "").trim().toLowerCase().slice(0, 320);
}

/** From the Auth admin API (trusted), not from the session cookie's user object. */
async function hasVerifiedFactor(userId: string): Promise<boolean> {
  const { data } = await serviceClient().auth.admin.mfa.listFactors({ userId });
  return (data?.factors || []).some((f) => f.status === "verified");
}

async function isAdminUser(userId: string): Promise<boolean> {
  const { data } = await serviceClient().from("admins").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

export async function loginAction(_prev: FormState, fd: FormData): Promise<FormState> {
  if (!(await viaAdminPath())) return { message: GENERIC_LOGIN };
  const base = adminBase()!;
  const email = emailOf(fd);
  const password = String(fd.get("password") || "");
  if (!email || !password || password.length > 200) return { message: GENERIC_LOGIN };
  if (await isRateLimited("login", email)) return { message: GENERIC_LOGIN };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await recordAttempt("login", email, false);
    return { message: GENERIC_LOGIN };
  }
  if (!(await isAdminUser(data.user.id))) {
    await supabase.auth.signOut({ scope: "local" });
    await recordAttempt("login", email, false);
    return { message: GENERIC_LOGIN };
  }
  await recordAttempt("login", email, true);
  // Full page load next (not a router redirect), so the new session cookie is sent.
  return { ok: true, next: (await hasVerifiedFactor(data.user.id)) ? `${base}/mfa` : base };
}

export async function forgotPasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const done: FormState = {
    ok: true,
    message: "If that address belongs to an admin, a reset link is on its way. Open it in this browser.",
  };
  if (!(await viaAdminPath())) return done;
  const email = emailOf(fd);
  if (!email || (await isRateLimited("reset", email))) return done;
  await recordAttempt("reset", email, false); // every request counts toward the limit
  const { data } = await serviceClient().from("admins").select("user_id").ilike("email", email).maybeSingle();
  if (data) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${await requestOrigin()}/auth/callback` });
    if (error) console.error("[admin] reset email failed:", error.message);
  }
  return done;
}

export async function setPasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdminAction();
  const password = String(fd.get("password") || "");
  const confirm = String(fd.get("confirm") || "");
  const problem = passwordProblem(password);
  if (problem) return { errors: { password: problem } };
  if (password !== confirm) return { errors: { confirm: "The two passwords don't match." } };

  const supabase = await createSupabaseServerClient();
  let { error } = await supabase.auth.updateUser({ password });
  // With "require current password" on, Supabase may refuse a session that
  // came from an invite or reset link (there is no current password to give).
  // Those sessions already proved the email address, so set it server-side.
  const fromLink = admin.methods.some((m) => ["invite", "recovery", "otp", "magiclink"].includes(m));
  if (error && fromLink && /current.?password|reauthenticat/i.test(`${error.code} ${error.message}`)) {
    ({ error } = await serviceClient().auth.admin.updateUserById(admin.id, { password }));
  }
  if (error) return { message: error.message };
  await writeAudit(admin, { action: "update", entity: "account", entityId: admin.id, summary: `${admin.email} set a new password` });
  return { ok: true, next: `${admin.base}?password=set` };
}

export async function mfaVerifyAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdminAction({ allowPendingMfa: true });
  const code = String(fd.get("code") || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return { errors: { code: "Enter the 6-digit code." } };
  if (await isRateLimited("mfa", admin.id)) return { message: "Too many attempts. Wait a few minutes and try again." };
  const supabase = await createSupabaseServerClient();
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp?.find((f) => f.status === "verified");
  if (!factor) return { ok: true, next: admin.base };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  await recordAttempt("mfa", admin.id, !error);
  if (error) return { errors: { code: "That code didn't work. Check your authenticator app's time and try again." } };
  return { ok: true, next: admin.base };
}

/** Signs out; the caller then loads the returned page in full (so the cleared cookie applies). */
export async function signOutAction(): Promise<{ next: string }> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  const base = adminBase();
  return { next: base ? `${base}/login` : "/" };
}

/**
 * Finishes an invite or password-reset link (called by /auth/callback). Only
 * an admin is told where the admin lives; anyone else is signed out.
 */
export async function completeAuthCallback(input: {
  code?: string;
  token_hash?: string;
  type?: string;
  access_token?: string;
  refresh_token?: string;
}): Promise<{ ok: boolean; next?: string }> {
  const base = adminBase();
  if (!base) return { ok: false };
  const supabase = await createSupabaseServerClient();
  let userId: string | undefined;
  if (input.code) {
    const { data } = await supabase.auth.exchangeCodeForSession(String(input.code).slice(0, 500));
    userId = data.user?.id;
  } else if (input.token_hash && (input.type === "invite" || input.type === "recovery")) {
    const { data } = await supabase.auth.verifyOtp({ token_hash: String(input.token_hash).slice(0, 500), type: input.type });
    userId = data.user?.id;
  } else if (input.access_token && input.refresh_token) {
    const { data } = await supabase.auth.setSession({
      access_token: String(input.access_token).slice(0, 4000),
      refresh_token: String(input.refresh_token).slice(0, 500),
    });
    userId = data.user?.id;
  }
  if (!userId) return { ok: false };
  if (!(await isAdminUser(userId))) {
    await supabase.auth.signOut({ scope: "local" });
    return { ok: false };
  }
  return { ok: true, next: `${base}/set-password` };
}
