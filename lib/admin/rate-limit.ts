import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { serviceClient } from "@/lib/supabase/service";

export type AttemptKind = "login" | "reset" | "mfa";

const WINDOW_MINUTES = 15;
const LIMITS: Record<AttemptKind, { perKey: number; perIp: number }> = {
  login: { perKey: 5, perIp: 20 },
  reset: { perKey: 3, perIp: 10 },
  mfa: { perKey: 6, perIp: 20 },
};

/** Keys are stored hashed (never raw emails or IPs). */
function hashKey(kind: AttemptKind, scope: "id" | "ip", value: string): string {
  const pepper = process.env.SUPABASE_SERVICE_ROLE_KEY || "dp";
  return createHash("sha256").update(`${pepper}:${kind}:${scope}:${value.trim().toLowerCase()}`).digest("hex");
}

async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for") || "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

/** True when this identity (email or user id) or this IP has too many recent failures. */
export async function isRateLimited(kind: AttemptKind, identity: string): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();
  const ip = await clientIp();
  const db = serviceClient();
  const count = async (key: string) => {
    const { count } = await db
      .from("auth_attempts")
      .select("id", { count: "exact", head: true })
      .eq("kind", kind)
      .eq("key", key)
      .eq("success", false)
      .gte("at", since);
    return count ?? 0;
  };
  const [byId, byIp] = await Promise.all([count(hashKey(kind, "id", identity)), count(hashKey(kind, "ip", ip))]);
  return byId >= LIMITS[kind].perKey || byIp >= LIMITS[kind].perIp;
}

export async function recordAttempt(kind: AttemptKind, identity: string, success: boolean): Promise<void> {
  const ip = await clientIp();
  const db = serviceClient();
  await db.from("auth_attempts").insert([
    { kind, key: hashKey(kind, "id", identity), success },
    { kind, key: hashKey(kind, "ip", ip), success },
  ]);
  if (Math.random() < 0.05) {
    await db.from("auth_attempts").delete().lt("at", new Date(Date.now() - 7 * 86_400_000).toISOString());
  }
}
