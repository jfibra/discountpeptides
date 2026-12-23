import { getAdmin, requestOrigin, viaAdminPath } from "@/lib/admin/auth";
import { allReviews, allSubscribers, clickDays } from "@/lib/admin/engagement";
import { writeAudit } from "@/lib/admin/audit";
import { toCsv } from "@/lib/admin/csv";
import { ENTITIES, isEntityKey } from "@/lib/admin/entities";
import { OFFER_CSV_COLUMNS } from "@/lib/admin/offers";
import { fetchAll, loadOffers, vendorOptions, type OfferStatus } from "@/lib/admin/queries";
import { serviceClient } from "@/lib/supabase/service";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: { params: Promise<{ entity: string }> }) {
  if (!(await viaAdminPath())) return notFound();
  const admin = await getAdmin();
  if (!admin || (admin.hasMfa && admin.aal !== "aal2")) return notFound();
  const { entity } = await params;
  const url = new URL(request.url);
  let csv: string;
  let count: number;

  if (entity === "offers") {
    const uuidRe = /^[0-9a-f-]{36}$/i;
    const sp = url.searchParams;
    const [rows, vendors] = await Promise.all([
      loadOffers({
        compoundId: uuidRe.test(sp.get("compound") || "") ? sp.get("compound")! : undefined,
        vendorId: uuidRe.test(sp.get("vendor") || "") ? sp.get("vendor")! : undefined,
        q: (sp.get("q") || "").slice(0, 80),
        status: (["stale", "errors", "hidden", "live"].includes(sp.get("status") || "") ? sp.get("status") : "all") as OfferStatus,
        staleDays: Number(sp.get("days")) || 7,
      }),
      vendorOptions(),
    ]);
    const vendorName = new Map(vendors.map((v) => [v.id, v.name]));
    csv = toCsv(
      OFFER_CSV_COLUMNS,
      rows.map((o) => [
        o.id, o.compound_name, vendorName.get(o.vendor_id), o.format, o.size_label, o.amount_mg, o.price, o.compare_at_price, o.currency,
        o.product_url, o.promo_code, o.no_code ? "yes" : "no", o.is_live ? "yes" : "no", o.visible ? "yes" : "no", o.last_checked_at, o.last_check_error, "",
      ])
    );
    count = rows.length;
  } else if (entity === "subscribers") {
    // Email addresses: owners only.
    if (admin.role !== "owner") return notFound();
    const origin = await requestOrigin();
    const rows = await allSubscribers();
    csv = toCsv(
      ["email", "status", "topics", "saved_peptides", "source", "subscribed_at", "unsubscribed_at", "updated_at", "unsubscribe_url", "consent_text"],
      rows.map((r) => [
        r.email, r.status, r.topics.join("; "), r.favourites.join("; "), r.source, r.subscribed_at, r.unsubscribed_at, r.updated_at,
        `${origin}/unsubscribe?t=${r.manage_token}`, r.consent_text,
      ])
    );
    count = rows.length;
  } else if (entity === "reviews") {
    const rows = await allReviews();
    csv = toCsv(
      ["id", "vendor", "rating", "reviewer_name", "review_text", "status", "created_at", "moderated_at"],
      rows.map((r) => [r.id, r.vendors?.name, r.rating, r.reviewer_name, r.review_text, r.status, r.created_at, r.moderated_at])
    );
    count = rows.length;
  } else if (entity === "clicks") {
    const days = [7, 30, 90, 365].includes(Number(url.searchParams.get("days"))) ? Number(url.searchParams.get("days")) : 30;
    const rows = await clickDays(days);
    csv = toCsv(["day", "compound", "vendor", "clicks"], rows.map((r) => [r.day, r.peptide, r.vendor, r.clicks]));
    count = rows.length;
  } else if (isEntityKey(entity) || entity === "audit") {
    const table = entity === "audit" ? "audit_log" : ENTITIES[entity].table;
    const rows = await fetchAll<Record<string, unknown>>((from, to) => serviceClient().from(table).select("*").order("id").range(from, to));
    const header = rows.length ? Object.keys(rows[0]) : ["id"];
    csv = toCsv(header, rows.map((r) => header.map((h) => r[h])));
    count = rows.length;
  } else {
    return notFound();
  }

  await writeAudit(admin, { action: "export", entity, summary: `Exported ${count} ${entity} row(s) as CSV` });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${entity}-${stamp}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
