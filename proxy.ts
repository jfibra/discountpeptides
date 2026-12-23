import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_REDIRECTS } from "@/lib/cms/defaults";
import { ADMIN_GATE_HEADER, adminGateValue } from "@/lib/admin/gate";
import { ADMIN_INTERNAL, adminSegment, supabaseAnonKey, supabasePublicConfigured, supabaseUrl } from "@/lib/supabase/env";

// ---------------------------------------------------------------------------
// CMS redirects: kept in memory for a minute. When the copy is older, one
// request waits for the refresh (at most 3s; on failure the old list stays),
// so an edit in the admin applies within about a minute on every instance.
// ---------------------------------------------------------------------------
type Target = { destination: string; status: number };
const REDIRECT_TTL_MS = 60_000;
const REDIRECT_RETRY_MS = 10_000;
const defaultRedirects = new Map<string, Target>(
  DEFAULT_REDIRECTS.map((r) => [r.source_path, { destination: r.destination, status: r.status_code }])
);
let redirectCache: { at: number; map: Map<string, Target> } | null = null;
let refreshing: Promise<void> | null = null;

function refreshRedirects(): Promise<void> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const qs = "select=source_path,destination,status_code&enabled=eq.true&limit=5000";
      const res = await fetch(`${supabaseUrl()}/rest/v1/redirects?${qs}`, {
        headers: { apikey: supabaseAnonKey(), Authorization: `Bearer ${supabaseAnonKey()}` },
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as { source_path: string; destination: string; status_code: number }[];
      redirectCache = { at: Date.now(), map: new Map(rows.map((r) => [r.source_path, { destination: r.destination, status: r.status_code }])) };
    } catch {
      // Keep what we had (or the built-in list) and try again in 10 seconds.
      redirectCache = { at: Date.now() - REDIRECT_TTL_MS + REDIRECT_RETRY_MS, map: redirectCache?.map ?? defaultRedirects };
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

async function findRedirect(pathname: string): Promise<Target | undefined> {
  const key = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (!supabasePublicConfigured()) return defaultRedirects.get(key);
  if (!redirectCache || Date.now() - redirectCache.at > REDIRECT_TTL_MS) await refreshRedirects();
  return (redirectCache?.map ?? defaultRedirects).get(key);
}

// ---------------------------------------------------------------------------
function adminHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Frame-Options", "DENY");
  return response;
}

function notFound(request: NextRequest): NextResponse {
  // No route lives here, so Next answers with its normal 404 page.
  return NextResponse.rewrite(new URL("/404-not-found", request.url));
}

/** Request headers to forward: the visitor's own, minus any gate header they sent. */
function forwardHeaders(request: NextRequest, gate: boolean): Headers {
  const headers = new Headers(request.headers);
  headers.delete(ADMIN_GATE_HEADER);
  if (gate) headers.set(ADMIN_GATE_HEADER, adminGateValue());
  return headers;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // The internal admin route is reachable only through ADMIN_PATH.
  if (pathname === ADMIN_INTERNAL || pathname.startsWith(`${ADMIN_INTERNAL}/`)) return notFound(request);

  const seg = adminSegment();
  if (seg && (pathname === `/${seg}` || pathname.startsWith(`/${seg}/`))) {
    const url = request.nextUrl.clone();
    url.pathname = ADMIN_INTERNAL + pathname.slice(seg.length + 1);
    let response = NextResponse.rewrite(url, { request: { headers: forwardHeaders(request, true) } });

    if (supabasePublicConfigured()) {
      // Refresh the Supabase session cookie (docs: call getClaims() right after creating the client).
      const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(cookiesToSet, headers) {
            for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
            response = NextResponse.rewrite(url, { request: { headers: forwardHeaders(request, true) } });
            for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
            for (const [k, v] of Object.entries(headers || {})) response.headers.set(k, v);
          },
        },
      });
      await supabase.auth.getClaims();
    }
    return adminHeaders(response);
  }

  if (pathname === "/auth/callback") return adminHeaders(NextResponse.next({ request: { headers: forwardHeaders(request, false) } }));

  const target = await findRedirect(pathname);
  if (target) {
    const dest = new URL(target.destination, request.url);
    if (!dest.search && request.nextUrl.search) dest.search = request.nextUrl.search;
    return NextResponse.redirect(dest, target.status);
  }
  return NextResponse.next({ request: { headers: forwardHeaders(request, false) } });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|.*\\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|map|json|txt|xml|webmanifest|woff2?|ttf|otf|mp4|webm|pdf)$).*)",
  ],
};
