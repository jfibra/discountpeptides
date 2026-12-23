import { serviceClient } from "@/lib/supabase/service";
import { TOKEN_RE, allowSubmission, clientIp, engagementEnabled, maskEmail } from "@/lib/engagement/server";

/**
 * Unsubscribe link for alert emails: /unsubscribe?t=<code>.
 * Opening the link shows a confirm button; only the POST unsubscribes, so
 * mail scanners that open links can't unsubscribe anyone. A POST with the
 * code in the query (RFC 8058 one-click, from mail apps) works too.
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function page(title: string, body: string, status = 200): Response {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${esc(title)} — Discount Peptides</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#07110d;color:#e8f1ec;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}
  .card{max-width:440px;width:100%;background:#0f1d17;border:1px solid #1f3a2e;border-radius:14px;padding:28px}
  h1{font-size:22px;margin:0 0 10px} p{margin:0 0 16px;color:#b7cbc1}
  button{background:#22c58b;color:#04120c;border:0;border-radius:9px;padding:11px 18px;font:600 15px system-ui,sans-serif;cursor:pointer}
  a{color:#79d9b8}
</style></head><body><main class="card">${body}<p style="margin:18px 0 0;font-size:14px"><a href="/">Back to Discount Peptides</a></p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" } });
}

const notFoundPage = () =>
  page("Link not recognised", `<h1>We couldn't find that subscription</h1><p>The link may be incomplete, or the address was already removed. If you still get emails, reply to one and we'll take you off.</p>`, 404);

export async function GET(request: Request) {
  if (!engagementEnabled()) return page("Unavailable", `<h1>Email alerts are paused</h1><p>Nothing is being sent right now.</p>`, 503);
  const token = new URL(request.url).searchParams.get("t") || "";
  if (!TOKEN_RE.test(token)) return notFoundPage();
  const { data } = await serviceClient().from("subscribers").select("email,status").eq("manage_token", token).maybeSingle();
  if (!data) return notFoundPage();
  if (data.status === "unsubscribed") {
    return page("Unsubscribed", `<h1>You're already unsubscribed</h1><p>${esc(maskEmail(data.email))} doesn't get our emails.</p>`);
  }
  return page(
    "Unsubscribe",
    `<h1>Unsubscribe from Discount Peptides emails?</h1><p>${esc(maskEmail(data.email))} will stop getting price alerts and deal emails.</p>
     <form method="post" action="/unsubscribe"><input type="hidden" name="t" value="${esc(token)}"><button type="submit">Unsubscribe</button></form>`
  );
}

export async function POST(request: Request) {
  if (!engagementEnabled()) return page("Unavailable", `<h1>Email alerts are paused</h1><p>Nothing is being sent right now.</p>`, 503);
  let token = new URL(request.url).searchParams.get("t") || "";
  if (!token) {
    const form = await request.formData().catch(() => null);
    token = String(form?.get("t") || "");
  }
  if (!TOKEN_RE.test(token)) return notFoundPage();
  if (!(await allowSubmission("unsubscribe", [{ scope: "ip", value: clientIp(request), max: 30 }]))) {
    return page("Try again later", `<h1>Too many requests</h1><p>Please try again in an hour, or reply to any of our emails.</p>`, 429);
  }
  const { data } = await serviceClient()
    .from("subscribers")
    .update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() })
    .eq("manage_token", token)
    .eq("status", "subscribed")
    .select("email");
  if (!data?.length) {
    const { data: row } = await serviceClient().from("subscribers").select("email").eq("manage_token", token).maybeSingle();
    if (!row) return notFoundPage();
    return page("Unsubscribed", `<h1>You're already unsubscribed</h1><p>${esc(maskEmail(row.email))} doesn't get our emails.</p>`);
  }
  return page("Unsubscribed", `<h1>You're unsubscribed</h1><p>${esc(maskEmail(data[0].email))} won't get any more emails from us. We keep a note that you unsubscribed.</p>`);
}
