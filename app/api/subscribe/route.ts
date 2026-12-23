import { serviceClient } from "@/lib/supabase/service";
import {
  EMAIL_RE, PAUSED, allowSubmission, botCheck, cleanFavourites, clientIp, engagementEnabled, json, knownNames, readJson, sameOrigin,
} from "@/lib/engagement/server";

// What the visitor agreed to, by the form they used (stored with the sign-up).
const CONSENT: Record<string, string> = {
  "homepage-band":
    "By subscribing you agree to receive occasional emails about price changes and vendor offers. Every email includes an unsubscribe link. We don't sell or share your address.",
  "first-visit-modal": "Occasional emails about deals, price drops and vendor offers. Email only — no phone number or postal address.",
};

/**
 * Email alerts sign-up (homepage band and the save / first-visit dialog).
 * A new address gets a private code back, which the browser keeps so later
 * stars update the saved list. Returning addresses get their list merged.
 */
export async function POST(request: Request) {
  if (!engagementEnabled()) return json({ error: PAUSED.signup, paused: true }, 503);
  if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
  const body = await readJson(request);
  if (!body) return json({ error: "Please enter a valid email address." }, 400);
  const bot = botCheck(body);
  if (bot === "bot") return json({ ok: true, returning: false }); // pretend; store nothing
  if (bot === "too-fast") return json({ error: "Please wait a few seconds and try again." }, 400);

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!EMAIL_RE.test(email) || email.length > 254) return json({ error: "Please enter a valid email address." }, 400);
  const source = typeof body.source === "string" && body.source in CONSENT ? body.source : "other";

  const ok = await allowSubmission("subscribe", [
    { scope: "ip", value: clientIp(request), max: 5 },
    { scope: "email", value: email, max: 5 },
  ]);
  if (!ok) return json({ error: "Too many sign-ups from here. Please try again in an hour." }, 429);

  const { compounds } = await knownNames();
  const favourites = cleanFavourites(body.favourites, compounds);
  const db = serviceClient();
  const { data: existing, error: readErr } = await db.from("subscribers").select("id,status,favourites").eq("email", email).maybeSingle();
  if (readErr) return json({ error: "Something went wrong. Please try again." }, 500);

  if (existing) {
    const merged = [...new Set([...(existing.favourites || []), ...favourites])].slice(0, 300);
    const resubscribe = existing.status !== "subscribed";
    const { error } = await db
      .from("subscribers")
      .update({
        favourites: merged,
        ...(resubscribe ? { status: "subscribed", subscribed_at: new Date().toISOString(), unsubscribed_at: null, consent_text: CONSENT[source] ?? null, source } : {}),
      })
      .eq("id", existing.id);
    if (error) return json({ error: "Something went wrong. Please try again." }, 500);
    return json({ ok: true, returning: true });
  }

  const { data: created, error } = await db
    .from("subscribers")
    .insert({ email, favourites, source, consent_text: CONSENT[source] ?? null })
    .select("manage_token")
    .single();
  if (error) {
    // Two sign-ups for the same address at once: the other one won.
    if (error.code === "23505") return json({ ok: true, returning: true });
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
  return json({ ok: true, returning: false, token: created.manage_token });
}
