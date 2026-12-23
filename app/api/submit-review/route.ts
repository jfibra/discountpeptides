import { serviceClient } from "@/lib/supabase/service";
import { PAUSED, allowSubmission, botCheck, clientIp, engagementEnabled, json, knownNames, readJson, sameOrigin } from "@/lib/engagement/server";

/** A vendor review from /suppliers. Stored as pending; shown once approved in the admin. */
export async function POST(request: Request) {
  if (!engagementEnabled()) return json({ error: PAUSED.review, paused: true }, 503);
  if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
  const body = await readJson(request);
  if (!body) return json({ error: "Please fill in the review." }, 400);
  const bot = botCheck(body);
  if (bot === "bot") return json({ ok: true }); // pretend; store nothing
  if (bot === "too-fast") return json({ error: "Please wait a few seconds and try again." }, 400);

  const rating = Number(body.rating);
  const name = typeof body.reviewer_name === "string" ? body.reviewer_name.trim() : "";
  const text = typeof body.review_text === "string" ? body.review_text.trim() : "";
  const vendor = typeof body.vendor === "string" ? body.vendor : "";
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: "Please select a star rating." }, 400);
  if (!name || name.length > 60) return json({ error: "Please enter your name or initials (up to 60 characters)." }, 400);
  if (text.length < 10 || text.length > 2000) return json({ error: "Reviews need 10 to 2,000 characters." }, 400);

  const { vendors } = await knownNames();
  const vendorId = vendors.get(vendor);
  if (!vendorId) return json({ error: "We don't list that vendor." }, 400);

  if (!(await allowSubmission("review", [{ scope: "ip", value: clientIp(request), max: 3 }]))) {
    return json({ error: "Too many reviews from here. Please try again in an hour." }, 429);
  }
  const { error } = await serviceClient().from("reviews").insert({ vendor_id: vendorId, rating, reviewer_name: name, review_text: text });
  if (error) return json({ error: "Something went wrong. Please try again." }, 500);
  return json({ ok: true });
}
