import { createHash } from "node:crypto";
import { adminSegment } from "@/lib/supabase/env";

/** Request header the proxy sets when it rewrites ADMIN_PATH onto the internal admin route. */
export const ADMIN_GATE_HEADER = "x-dp-admin-gate";

/**
 * Value of that header: derived from server-only secrets, so a visitor can't
 * forge it to reach the internal route directly if the proxy were bypassed.
 */
export function adminGateValue(): string {
  return createHash("sha256")
    .update(`dp-admin-gate:${adminSegment() || ""}:${process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || ""}`)
    .digest("hex")
    .slice(0, 40);
}
