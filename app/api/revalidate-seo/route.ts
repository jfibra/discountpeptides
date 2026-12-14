import crypto from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { TAG_ALL } from "@/lib/mydailykit";

const MAX_SKEW_SECONDS = 300;

function ageSeconds(timestamp: string | null): number {
  const ts = String(timestamp || "").trim();
  if (/^\d+(\.\d+)?$/.test(ts)) {
    let n = Number(ts);
    if (n > 1e12) n /= 1000;
    return Math.abs(Date.now() / 1000 - n);
  }
  const t = Date.parse(ts);
  return Number.isNaN(t) ? Infinity : Math.abs(Date.now() - t) / 1000;
}

function signatureValid(
  secret: string,
  timestamp: string,
  rawBody: string,
  header: string
): boolean {
  if (!secret || !timestamp || !header) return false;
  const expected = Buffer.from(
    "sha256=" +
      crypto
        .createHmac("sha256", secret)
        .update(`${timestamp}.${rawBody}`)
        .digest("hex")
  );
  return String(header)
    .split(/[\s,]+/)
    .filter(Boolean)
    .some((sig) => {
      const given = Buffer.from(sig.startsWith("sha256=") ? sig : "sha256=" + sig);
      return given.length === expected.length && crypto.timingSafeEqual(given, expected);
    });
}

function extractPaths(event: Record<string, unknown>): string[] {
  const data = event.data as Record<string, unknown> | undefined;
  const payload = event.payload as Record<string, unknown> | undefined;
  const candidates: unknown[] = [event.paths, data?.paths, payload?.paths];
  if (typeof event.path === "string") candidates.push([event.path]);
  const list = (candidates.find(Array.isArray) as unknown[]) || [];
  return [
    ...new Set(
      list
        .filter((p): p is string => typeof p === "string" && p.startsWith("/"))
        .map((p) => (p.length > 1 ? p.replace(/\/+$/, "") : p))
    ),
  ];
}

export async function POST(request: Request) {
  const secret = process.env.MYDAILYKIT_WEBHOOK_SECRET || "";
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "webhook secret not configured" },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  if (rawBody.length > 1024 * 1024) {
    return NextResponse.json({ ok: false, error: "payload too large" }, { status: 413 });
  }

  const timestamp = request.headers.get("x-mydailykit-timestamp");
  const signature = request.headers.get("x-mydailykit-signature");
  if (!timestamp || !signature) {
    return NextResponse.json({ ok: false, error: "missing signature headers" }, { status: 401 });
  }
  if (ageSeconds(timestamp) > MAX_SKEW_SECONDS) {
    return NextResponse.json({ ok: false, error: "stale timestamp" }, { status: 401 });
  }
  if (!signatureValid(secret, timestamp, rawBody, signature)) {
    return NextResponse.json({ ok: false, error: "invalid signature" }, { status: 401 });
  }

  let event: Record<string, unknown> = {};
  try {
    event = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
  } catch {
    return NextResponse.json({ ok: false, error: "invalid JSON" }, { status: 400 });
  }

  const paths = extractPaths(event);
  const isSiteWide =
    !paths.length || event.event === "seo.defaults.updated" || paths.includes("/");

  const tags = isSiteWide
    ? [TAG_ALL, ...paths.map((p) => `${TAG_ALL}:${p}`)]
    : paths.map((p) => `${TAG_ALL}:${p}`);
  tags.push(`${TAG_ALL}:sitemap`, `${TAG_ALL}:robots`);
  const uniqueTags = [...new Set(tags)];

  for (const tag of uniqueTags) {
    revalidateTag(tag, { expire: 0 });
  }
  if (isSiteWide) {
    revalidatePath("/", "layout");
  } else {
    for (const p of paths) revalidatePath(p);
  }

  return NextResponse.json({ ok: true, revalidated: uniqueTags, now: Date.now() });
}

export function GET() {
  return NextResponse.json({ ok: false, error: "POST only" }, { status: 405 });
}
