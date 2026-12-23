import { serviceClient } from "@/lib/supabase/service";
import { clientIp, engagementEnabled, knownNames, readJson } from "@/lib/engagement/server";

const SUPPLIERS_LABEL = "Suppliers page"; // what /suppliers sends instead of a peptide

// Repeat clicks from one address are capped in memory (the address is never stored).
const recent = new Map<string, { n: number; until: number }>();
function allowClick(ip: string): boolean {
  const now = Date.now();
  if (recent.size > 5000) for (const [k, v] of recent) if (v.until < now) recent.delete(k);
  const r = recent.get(ip);
  if (!r || r.until < now) {
    recent.set(ip, { n: 1, until: now + 10 * 60_000 });
    return true;
  }
  r.n++;
  return r.n <= 40;
}

/** Adds one to the vendor + peptide counter for today. Who clicked isn't recorded. */
export async function POST(request: Request) {
  const done = new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  if (!engagementEnabled()) return done;
  const body = await readJson(request, 2000);
  const vendor = typeof body?.vendor === "string" ? body.vendor : "";
  const peptide = typeof body?.peptide === "string" ? body.peptide : "";
  if (!vendor || !peptide || !allowClick(clientIp(request))) return done;
  try {
    const { vendors, compounds } = await knownNames();
    if (!vendors.has(vendor) || (!compounds.has(peptide) && peptide !== SUPPLIERS_LABEL)) return done;
    await serviceClient().rpc("count_click", { p_peptide: peptide, p_vendor: vendor });
  } catch {
    // Counting must never get in the way of the visitor's click.
  }
  return done;
}
