"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/admin/actions/engagement";

/** Runs a server action (already bound to its arguments), then refreshes the page. */
export function ActionButton({
  action,
  label,
  busyLabel,
  confirmText,
  className = "a-btn ghost sm",
}: {
  action: () => Promise<ActionResult>;
  label: string;
  busyLabel?: string;
  confirmText?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<ActionResult | null>(null);
  return (
    <span className="a-inline-action">
      <button
        type="button"
        className={className}
        disabled={pending}
        onClick={() => {
          if (confirmText && !window.confirm(confirmText)) return;
          startTransition(async () => {
            const res = await action();
            setMsg(res.ok ? null : res);
            if (res.ok) router.refresh();
          });
        }}
      >
        {pending ? busyLabel || "Working…" : label}
      </button>
      {msg?.message && <span className="a-err">{msg.message}</span>}
    </span>
  );
}
