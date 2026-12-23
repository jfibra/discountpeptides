import { serviceClient } from "@/lib/supabase/service";
import { TOKEN_RE, allowSubmission, cleanFavourites, clientIp, engagementEnabled, json, knownNames, readJson, sameOrigin } from "@/lib/engagement/server";

/**
 * Keeps a subscriber's saved peptides in step with their stars. Needs the
 * private code their browser got at sign-up; without it nothing changes.
 */
export async function POST(request: Request) {
  if (!engagementEnabled()) return json({ error: "Paused.", paused: true }, 503);
  if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
  const body = await readJson(request);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!body || !TOKEN_RE.test(token)) return json({ error: "Unknown code." }, 404);
  if (!(await allowSubmission("watchlist", [{ scope: "ip", value: clientIp(request), max: 120 }]))) {
    return json({ error: "Too many updates. Please try again later." }, 429);
  }
  const { compounds } = await knownNames();
  const { data, error } = await serviceClient()
    .from("subscribers")
    .update({ favourites: cleanFavourites(body.favourites, compounds) })
    .eq("manage_token", token)
    .select("id");
  if (error) return json({ error: "Something went wrong." }, 500);
  if (!data?.length) return json({ error: "Unknown code." }, 404);
  return json({ ok: true });
}
