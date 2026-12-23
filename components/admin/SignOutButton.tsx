"use client";

import { useState } from "react";
import { signOutAction } from "@/lib/admin/actions/auth";

export function SignOutButton({ className = "a-btn ghost sm", label = "Sign out" }: { className?: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const { next } = await signOutAction();
        window.location.assign(next);
      }}
    >
      {busy ? "Signing out…" : label}
    </button>
  );
}
