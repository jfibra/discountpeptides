"use server";

import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { serviceClient } from "@/lib/supabase/service";
import { NotAllowedError, requestOrigin, requireAdminAction } from "../auth";
import { writeAudit } from "../audit";
import { passwordProblem } from "../password";
import type { FormState } from "../records";

function failure(e: unknown): FormState {
  if (e && typeof e === "object" && "digest" in e) throw e;
  if (!(e instanceof NotAllowedError)) console.error("[admin]", e);
  return { message: (e as Error)?.message || "Something went wrong." };
}

const roleSchema = z.enum(["owner", "editor"]);

/**
 * Invites an admin (owners only). Supabase emails the invite; while custom
 * SMTP isn't set up that email can fail, so the owner gets a one-time link to
 * pass on instead.
 */
export async function inviteAdminAction(_prev: FormState & { link?: string }, fd: FormData): Promise<FormState & { link?: string }> {
  try {
    const admin = await requireAdminAction({ role: "owner" });
    const email = String(fd.get("email") || "").trim().toLowerCase();
    if (!z.email().safeParse(email).success) return { errors: { email: "Enter an email address." } };
    const role = roleSchema.safeParse(fd.get("role"));
    if (!role.success) return { errors: { role: "Pick a role." } };
    const db = serviceClient();
    const { data: already } = await db.from("admins").select("user_id").ilike("email", email).maybeSingle();
    if (already) return { errors: { email: "That person is already an admin." } };

    const redirectTo = `${await requestOrigin()}/auth/callback`;
    let userId: string | undefined;
    let link: string | undefined;
    const invited = await db.auth.admin.inviteUserByEmail(email, { redirectTo });
    if (!invited.error && invited.data.user) {
      userId = invited.data.user.id;
    } else {
      // Email couldn't be sent (or the user exists): make a link to hand over instead.
      const asInvite = await db.auth.admin.generateLink({ type: "invite", email, options: { redirectTo } });
      const generated = asInvite.error ? await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } }) : asInvite;
      if (generated.error || !generated.data.user) {
        return { message: `Couldn't invite: ${invited.error?.message || generated.error?.message || "unknown error"}` };
      }
      userId = generated.data.user.id;
      link = generated.data.properties.action_link;
    }
    const { error } = await db.from("admins").upsert({ user_id: userId, email, role: role.data, invited_by: admin.id }, { onConflict: "user_id" });
    if (error) return { message: error.message };
    await writeAudit(admin, {
      action: "invite",
      entity: "admins",
      entityId: userId,
      summary: `Invited ${email} as ${role.data}${link ? " (link handed over manually)" : ""}`,
      after: { email, role: role.data },
    });
    return link
      ? { ok: true, link, message: `Supabase couldn't email ${email} (custom SMTP isn't set up yet). Send them this one-time link yourself. It signs them in, so share it privately.` }
      : { ok: true, message: `Invite emailed to ${email}.` };
  } catch (e) {
    return failure(e);
  }
}

async function ownerCount(): Promise<number> {
  const { count } = await serviceClient().from("admins").select("user_id", { count: "exact", head: true }).eq("role", "owner");
  return count ?? 0;
}

export async function setAdminRoleAction(userId: string, role: string): Promise<FormState> {
  try {
    const admin = await requireAdminAction({ role: "owner" });
    const r = roleSchema.parse(role);
    const db = serviceClient();
    const { data: before } = await db.from("admins").select("*").eq("user_id", z.uuid().parse(userId)).maybeSingle();
    if (!before) return { message: "That admin no longer exists." };
    if (before.role === "owner" && r !== "owner" && (await ownerCount()) <= 1) return { message: "Keep at least one owner." };
    const { error } = await db.from("admins").update({ role: r }).eq("user_id", userId);
    if (error) return { message: error.message };
    await writeAudit(admin, { action: "update", entity: "admins", entityId: userId, summary: `${before.email} is now ${r}`, before, after: { ...before, role: r } });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

/** Removes an admin and deletes their login (public sign-up is off, so it has no other use). */
export async function removeAdminAction(userId: string): Promise<FormState> {
  try {
    const admin = await requireAdminAction({ role: "owner" });
    const id = z.uuid().parse(userId);
    if (id === admin.id) return { message: "You can't remove yourself." };
    const db = serviceClient();
    const { data: before } = await db.from("admins").select("*").eq("user_id", id).maybeSingle();
    if (!before) return { ok: true };
    if (before.role === "owner" && (await ownerCount()) <= 1) return { message: "Keep at least one owner." };
    const { error } = await db.from("admins").delete().eq("user_id", id);
    if (error) return { message: error.message };
    const { error: delErr } = await db.auth.admin.deleteUser(id);
    if (delErr) console.error("[admin] could not delete auth user", delErr.message);
    await writeAudit(admin, { action: "delete", entity: "admins", entityId: id, summary: `Removed admin ${before.email}`, before });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// ---------------------------------------------------------------------------
// Own account
// ---------------------------------------------------------------------------
export async function changePasswordAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const admin = await requireAdminAction();
    const current = String(fd.get("current") || "");
    const password = String(fd.get("password") || "");
    const confirm = String(fd.get("confirm") || "");
    if (!current) return { errors: { current: "Enter your current password." } };
    const problem = passwordProblem(password);
    if (problem) return { errors: { password: problem } };
    if (password !== confirm) return { errors: { confirm: "The two passwords don't match." } };
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.updateUser({ password, current_password: current });
    if (error) {
      const text = `${error.code || ""} ${error.message}`;
      if (/reauthenticat/i.test(text)) return { message: "For security, sign out and sign in again, then change your password within 24 hours." };
      if (/current.?password|invalid/i.test(text)) return { errors: { current: "That isn't your current password." } };
      return { message: error.message };
    }
    await writeAudit(admin, { action: "update", entity: "account", entityId: admin.id, summary: `${admin.email} changed their password` });
    return { ok: true, message: "Password changed." };
  } catch (e) {
    return failure(e);
  }
}

/** Starts TOTP setup: returns the QR code (SVG data URL) and the secret for manual entry. */
export async function mfaEnrollStartAction(): Promise<{ factorId?: string; qr?: string; secret?: string; error?: string }> {
  try {
    await requireAdminAction();
    const supabase = await createSupabaseServerClient();
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const f of factors?.all || []) {
      if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
    if (error || !data) return { error: error?.message || "Couldn't start setup." };
    return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  } catch (e) {
    return { error: failure(e).message };
  }
}

export async function mfaEnrollVerifyAction(factorId: string, code: string): Promise<FormState> {
  try {
    const admin = await requireAdminAction();
    const c = String(code || "").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(c)) return { errors: { code: "Enter the 6-digit code." } };
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: z.uuid().parse(factorId), code: c });
    if (error) return { errors: { code: "That code didn't work. Try the newest code from the app." } };
    await writeAudit(admin, { action: "update", entity: "account", entityId: admin.id, summary: `${admin.email} turned on two-step sign-in (TOTP)` });
    return { ok: true, message: "Two-step sign-in is on. You'll be asked for a code when you sign in." };
  } catch (e) {
    return failure(e);
  }
}

export async function mfaRemoveAction(factorId: string): Promise<FormState> {
  try {
    const admin = await requireAdminAction();
    if (admin.aal !== "aal2") return { message: "Sign in with your code first." };
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.mfa.unenroll({ factorId: z.uuid().parse(factorId) });
    if (error) return { message: error.message };
    await writeAudit(admin, { action: "update", entity: "account", entityId: admin.id, summary: `${admin.email} turned off two-step sign-in (TOTP)` });
    return { ok: true, message: "Two-step sign-in is off." };
  } catch (e) {
    return failure(e);
  }
}
