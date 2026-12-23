"use client";

import { useEffect, useRef, useState } from "react";
import { completeAuthCallback } from "@/lib/admin/actions/auth";

/**
 * Reads the tokens Supabase puts in the URL (hash for invites, ?code= for
 * password resets), hands them to the server to set the session cookie, then
 * clears them from the address bar. Only admins are sent on.
 */
export function AuthCallback() {
  const [failed, setFailed] = useState(false);
  const ran = useRef(false);
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    window.history.replaceState(null, "", window.location.pathname);
    const linkError = hash.get("error") || query.get("error");
    const result = linkError
      ? Promise.resolve({ ok: false, next: undefined })
      : completeAuthCallback({
          code: query.get("code") || undefined,
          token_hash: query.get("token_hash") || undefined,
          type: query.get("type") || hash.get("type") || undefined,
          access_token: hash.get("access_token") || undefined,
          refresh_token: hash.get("refresh_token") || undefined,
        });
    result
      .then((res) => {
        if (res.ok && res.next) window.location.replace(res.next);
        else setFailed(true);
      })
      .catch(() => setFailed(true));
  }, []);
  return failed ? (
    <>
      <h1>This link doesn&apos;t work</h1>
      <p>It may have expired or been used already. Ask an owner for a new invite, or request a new reset link.</p>
    </>
  ) : (
    <>
      <h1>Signing you in…</h1>
      <p>One moment.</p>
    </>
  );
}
