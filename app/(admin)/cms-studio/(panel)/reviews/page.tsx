import type { Metadata } from "next";
import { ActionButton } from "@/components/admin/ActionButton";
import { deleteReviewsAction, setReviewStatusAction } from "@/lib/admin/actions/engagement";
import { requireAdmin } from "@/lib/admin/auth";
import { ENGAGEMENT_PAGE, listReviews, type ReviewStatus } from "@/lib/admin/engagement";
import { serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Reviews" };

const TABS: { key: ReviewStatus | "all"; label: string }[] = [
  { key: "pending", label: "Waiting" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All" },
];

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = (TABS.some((t) => t.key === sp.status) ? sp.status : "pending") as ReviewStatus | "all";
  const page = Math.max(1, Number(sp.page) || 1);
  const db = serviceClient();
  const [{ rows, count }, ...tabCounts] = await Promise.all([
    listReviews({ status, page }),
    ...TABS.map((t) => {
      const q = db.from("reviews").select("id", { count: "exact", head: true });
      return (t.key === "all" ? q : q.eq("status", t.key)).then((r) => r.count ?? 0);
    }),
  ]);
  const pages = Math.max(1, Math.ceil(count / ENGAGEMENT_PAGE));
  const link = (s: string, p?: number) => `${admin.base}/reviews?${new URLSearchParams({ status: s, ...(p && p > 1 ? { page: String(p) } : {}) })}`;
  const pendingIds = status === "pending" ? rows.map((r) => r.id) : [];
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Reviews</h1>
          <p>Vendor reviews from the Suppliers page. They appear on the site only once approved (within a minute). Reviews should be about service only: no products, uses, doses or effects.</p>
        </div>
        <a className="a-btn ghost" href={`${admin.base}/export/reviews`}>Export CSV</a>
      </div>
      <div className="a-toolbar">
        {TABS.map((t, i) => (
          <a key={t.key} className={`a-btn sm ${t.key === status ? "" : "ghost"}`} href={link(t.key)}>{t.label} ({tabCounts[i]})</a>
        ))}
        {pendingIds.length > 1 && (
          <ActionButton
            action={setReviewStatusAction.bind(null, pendingIds, "approved")}
            label={`Approve all ${pendingIds.length} shown`}
            busyLabel="Approving…"
            confirmText={`Approve all ${pendingIds.length} reviews on this page? Read them first.`}
          />
        )}
      </div>
      {rows.length ? (
        <div className="a-table-wrap">
          <table className="a-table">
            <thead><tr><th>Received (UTC)</th><th>Vendor</th><th>Rating</th><th>Name</th><th>Review</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="a-small" style={{ whiteSpace: "nowrap", verticalAlign: "top" }}>{new Date(r.created_at).toISOString().slice(0, 16).replace("T", " ")}</td>
                  <td style={{ verticalAlign: "top" }}>{r.vendors?.name ?? "—"}</td>
                  <td style={{ verticalAlign: "top", whiteSpace: "nowrap" }} aria-label={`${r.rating} of 5`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</td>
                  <td style={{ verticalAlign: "top" }}>{r.reviewer_name}</td>
                  <td style={{ verticalAlign: "top", maxWidth: 520, whiteSpace: "pre-wrap" }}>{r.review_text}</td>
                  <td style={{ verticalAlign: "top" }}><span className={`a-pill ${r.status === "approved" ? "ok" : r.status === "pending" ? "warn" : ""}`}>{r.status === "pending" ? "waiting" : r.status}</span></td>
                  <td style={{ verticalAlign: "top", whiteSpace: "nowrap" }}>
                    {r.status !== "approved" && <ActionButton action={setReviewStatusAction.bind(null, [r.id], "approved")} label="Approve" busyLabel="…" className="a-btn sm" />}{" "}
                    {r.status !== "rejected" && <ActionButton action={setReviewStatusAction.bind(null, [r.id], "rejected")} label="Reject" busyLabel="…" />}{" "}
                    <ActionButton action={deleteReviewsAction.bind(null, [r.id])} label="Delete" busyLabel="…" className="a-btn danger sm" confirmText="Delete this review for good?" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="a-muted">{status === "pending" ? "No reviews waiting." : "No reviews here."}</p>
      )}
      {pages > 1 && (
        <div className="a-actions" style={{ marginTop: 12 }}>
          {page > 1 && <a className="a-btn ghost sm" href={link(status, page - 1)}>← Previous</a>}
          <span className="a-muted a-small">Page {page} of {pages}</span>
          {page < pages && <a className="a-btn ghost sm" href={link(status, page + 1)}>Next →</a>}
        </div>
      )}
    </>
  );
}
