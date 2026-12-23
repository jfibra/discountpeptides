import "server-only";
import { serviceClient } from "@/lib/supabase/service";
import type { AdminUser } from "./auth";

export interface AuditEntry {
  action: string; // create | update | delete | import | invite | ...
  entity: string; // table or area
  entityId?: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
}

/** Fields that change on every save and say nothing about the edit. */
const NOISE = new Set(["updated_at", "created_at"]);

function strip(v: unknown): unknown {
  if (!v || typeof v !== "object" || Array.isArray(v)) return v ?? null;
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => !NOISE.has(k)));
}

/** Records who changed what, with before/after values. Never throws (the change itself already succeeded). */
export async function writeAudit(actor: Pick<AdminUser, "id" | "email">, e: AuditEntry): Promise<void> {
  try {
    await serviceClient()
      .from("audit_log")
      .insert({
        actor_id: actor.id,
        actor_email: actor.email,
        action: e.action,
        entity: e.entity,
        entity_id: e.entityId ?? null,
        summary: e.summary.slice(0, 500),
        before: strip(e.before),
        after: strip(e.after),
      });
  } catch (err) {
    console.error("[audit] could not write the audit log", err);
  }
}

/** Keys whose values differ between two rows (for summaries). */
export function changedKeys(before: Record<string, unknown> | null, after: Record<string, unknown> | null): string[] {
  if (!before || !after) return [];
  return Object.keys(after).filter((k) => !NOISE.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}
