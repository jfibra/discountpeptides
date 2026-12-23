"use server";

import { z } from "zod";
import { maskEmail } from "@/lib/engagement/server";
import { serviceClient } from "@/lib/supabase/service";
import { NotAllowedError, requireAdminAction } from "../auth";
import { writeAudit } from "../audit";
import { CMS_TAGS, revalidateCms } from "../revalidate";

export interface ActionResult {
  ok?: boolean;
  message?: string;
}

function failure(e: unknown): ActionResult {
  if (e && typeof e === "object" && "digest" in e) throw e;
  if (!(e instanceof NotAllowedError)) console.error("[admin]", e);
  return { message: (e as Error)?.message || "Something went wrong." };
}

const ids = z.array(z.uuid()).min(1).max(200);
const reviewStatus = z.enum(["pending", "approved", "rejected"]);

/** Approve, reject or return reviews to pending. Approved ones show on /suppliers within a minute. */
export async function setReviewStatusAction(reviewIds: string[], status: string): Promise<ActionResult> {
  try {
    const admin = await requireAdminAction();
    const list = ids.parse(reviewIds);
    const next = reviewStatus.parse(status);
    const db = serviceClient();
    const { data: before } = await db.from("reviews").select("id,status,rating,reviewer_name,vendors(name)").in("id", list);
    const { error } = await db
      .from("reviews")
      .update({ status: next, moderated_at: new Date().toISOString(), moderated_by: admin.id })
      .in("id", list);
    if (error) throw new Error(error.message);
    for (const r of (before || []) as unknown as { id: string; status: string; rating: number; reviewer_name: string; vendors: { name: string } | null }[]) {
      if (r.status === next) continue;
      await writeAudit(admin, {
        action: next === "approved" ? "approve" : next === "rejected" ? "reject" : "update",
        entity: "reviews",
        entityId: r.id,
        summary: `${next === "approved" ? "Approved" : next === "rejected" ? "Rejected" : "Moved to pending"} ${r.rating}★ review of ${r.vendors?.name ?? "a vendor"} by "${r.reviewer_name}"`,
        before: { status: r.status },
        after: { status: next },
      });
    }
    revalidateCms([CMS_TAGS.reviews]);
    return { ok: true, message: `${list.length} review${list.length === 1 ? "" : "s"} ${next === "pending" ? "moved to pending" : next}.` };
  } catch (e) {
    return failure(e);
  }
}

export async function deleteReviewsAction(reviewIds: string[]): Promise<ActionResult> {
  try {
    const admin = await requireAdminAction();
    const list = ids.parse(reviewIds);
    const db = serviceClient();
    const { data: before } = await db.from("reviews").select("id,status,rating,reviewer_name,review_text,vendors(name)").in("id", list);
    const { error } = await db.from("reviews").delete().in("id", list);
    if (error) throw new Error(error.message);
    for (const r of (before || []) as unknown as { id: string; status: string; rating: number; reviewer_name: string; review_text: string; vendors: { name: string } | null }[]) {
      await writeAudit(admin, {
        action: "delete",
        entity: "reviews",
        entityId: r.id,
        summary: `Deleted ${r.status} ${r.rating}★ review of ${r.vendors?.name ?? "a vendor"} by "${r.reviewer_name}"`,
        before: { status: r.status, rating: r.rating, reviewer_name: r.reviewer_name, review_text: r.review_text },
      });
    }
    revalidateCms([CMS_TAGS.reviews]);
    return { ok: true, message: `Deleted ${list.length} review${list.length === 1 ? "" : "s"}.` };
  } catch (e) {
    return failure(e);
  }
}

/** Owners only: subscriber emails are personal data. */
export async function unsubscribeSubscriberAction(id: string): Promise<ActionResult> {
  try {
    const admin = await requireAdminAction({ role: "owner" });
    const subId = z.uuid().parse(id);
    const { data, error } = await serviceClient()
      .from("subscribers")
      .update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() })
      .eq("id", subId)
      .eq("status", "subscribed")
      .select("email");
    if (error) throw new Error(error.message);
    if (!data?.length) return { message: "Already unsubscribed." };
    await writeAudit(admin, {
      action: "unsubscribe",
      entity: "subscribers",
      entityId: subId,
      summary: `Unsubscribed ${maskEmail(data[0].email)}`,
      before: { status: "subscribed" },
      after: { status: "unsubscribed" },
    });
    return { ok: true, message: `${data[0].email} is unsubscribed.` };
  } catch (e) {
    return failure(e);
  }
}

/**
 * Deletes a subscriber completely (for "please delete my data" requests).
 * The audit log keeps only a masked address, so the email doesn't live on there.
 */
export async function deleteSubscriberAction(id: string): Promise<ActionResult> {
  try {
    const admin = await requireAdminAction({ role: "owner" });
    const subId = z.uuid().parse(id);
    const { data, error } = await serviceClient().from("subscribers").delete().eq("id", subId).select("email,status");
    if (error) throw new Error(error.message);
    if (!data?.length) return { message: "That subscriber was already deleted." };
    await writeAudit(admin, {
      action: "delete",
      entity: "subscribers",
      entityId: subId,
      summary: `Deleted subscriber ${maskEmail(data[0].email)} (${data[0].status})`,
    });
    return { ok: true, message: "Subscriber deleted." };
  } catch (e) {
    return failure(e);
  }
}
