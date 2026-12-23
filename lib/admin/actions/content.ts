"use server";

import { redirect } from "next/navigation";
import { CMS_TAGS } from "@/lib/cms/tags";
import { serviceClient } from "@/lib/supabase/service";
import { NotAllowedError, requireAdminAction } from "../auth";
import { writeAudit } from "../audit";
import { isEntityKey } from "../entities";
import { MEDIA_BUCKET, uploadImage } from "../media";
import { addOffers, deleteOffers, importOffersCsv, updateOffers, type CsvImportResult } from "../offers";
import { dbMessage, deleteRecord, saveRecord, ValidationError, type FormState } from "../records";
import { revalidateCms } from "../revalidate";
import { plainText, sanitizeCopyHtml } from "../sanitize";

function failure(e: unknown): FormState {
  if (e instanceof ValidationError) return { message: e.message, errors: e.errors };
  if (e instanceof NotAllowedError) return { message: e.message };
  // redirect() / notFound() must propagate
  if (e && typeof e === "object" && "digest" in e) throw e;
  console.error("[admin]", e);
  return { message: (e as Error)?.message || "Something went wrong." };
}

// ---------------------------------------------------------------------------
// Generic records (categories, compounds, vendors, sales, SEO, redirects)
// ---------------------------------------------------------------------------
export async function saveEntityAction(entity: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  let target: string;
  try {
    if (!isEntityKey(entity)) throw new Error("Unknown record type.");
    const admin = await requireAdminAction();
    const saved = await saveRecord(entity, id, fd, admin);
    target = `${admin.base}/${entity}/${saved.id}?saved=1`;
  } catch (e) {
    return failure(e);
  }
  redirect(target);
}

export async function deleteEntityAction(entity: string, id: string): Promise<FormState> {
  let target: string;
  try {
    if (!isEntityKey(entity)) throw new Error("Unknown record type.");
    const admin = await requireAdminAction();
    await deleteRecord(entity, id, admin);
    target = `${admin.base}/${entity}?deleted=1`;
  } catch (e) {
    return failure(e);
  }
  redirect(target);
}

// ---------------------------------------------------------------------------
// Site copy
// ---------------------------------------------------------------------------
export async function saveCopyAction(key: string, _prev: FormState & { content?: string; savedAt?: number }, fd: FormData): Promise<FormState & { content?: string; savedAt?: number }> {
  try {
    const admin = await requireAdminAction();
    const db = serviceClient();
    const { data: before } = await db.from("site_copy").select("*").eq("key", key).maybeSingle();
    if (!before) throw new Error("That copy block doesn't exist.");
    const enabled = fd.get("enabled") === "on";
    let content: string;
    if (before.format === "json") {
      const items: { title: string; body: string }[] = [];
      for (let i = 0; i < 30; i++) {
        const title = plainText(String(fd.get(`title_${i}`) || ""));
        const body = plainText(String(fd.get(`body_${i}`) || ""));
        if (title || body) {
          if (!title || !body) return { errors: { [`item_${i}`]: "Each item needs a title and text." } };
          items.push({ title: title.slice(0, 200), body: body.slice(0, 2000) });
        }
      }
      if (!items.length) return { errors: { item_0: "Keep at least one item." } };
      content = JSON.stringify(items, null, 2);
    } else if (before.format === "text") {
      content = plainText(String(fd.get("content") || "")).slice(0, 2000);
      if (key === "contact.email" && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(content)) return { errors: { content: "Enter an email address." } };
    } else {
      content = sanitizeCopyHtml(String(fd.get("content") || "")).trim().slice(0, 50000);
    }
    if (!content) return { errors: { content: "Required (turn the block off instead to show the built-in text)." } };
    const { data: after, error } = await db.from("site_copy").update({ content, enabled }).eq("key", key).select("*").single();
    if (error) throw new Error(dbMessage(error));
    await writeAudit(admin, {
      action: "update",
      entity: "site_copy",
      entityId: key,
      summary: `Updated copy "${before.label}" (${before.page})${before.enabled !== enabled ? (enabled ? ", turned on" : ", turned off") : ""}`,
      before,
      after,
    });
    revalidateCms([CMS_TAGS.copy]);
    return { ok: true, message: "Saved. The site shows it on the next page load.", content, savedAt: Date.now() };
  } catch (e) {
    return failure(e);
  }
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------
export async function addOffersAction(compoundId: string, rows: unknown[]): Promise<{ added: number; errors: string[] }> {
  try {
    const admin = await requireAdminAction();
    return await addOffers(compoundId, Array.isArray(rows) ? rows.slice(0, 200) : [], admin);
  } catch (e) {
    return { added: 0, errors: [failure(e).message || "Something went wrong."] };
  }
}

export async function updateOffersAction(patches: unknown[]): Promise<{ saved: number; errors: string[] }> {
  try {
    const admin = await requireAdminAction();
    return await updateOffers(Array.isArray(patches) ? patches.slice(0, 500) : [], admin);
  } catch (e) {
    return { saved: 0, errors: [failure(e).message || "Something went wrong."] };
  }
}

export async function deleteOffersAction(ids: unknown[]): Promise<{ deleted: number; error?: string }> {
  try {
    const admin = await requireAdminAction();
    return { deleted: await deleteOffers(Array.isArray(ids) ? ids : [], admin) };
  } catch (e) {
    return { deleted: 0, error: failure(e).message };
  }
}

export async function importOffersCsvAction(
  _prev: (FormState & { result?: CsvImportResult }) | null,
  fd: FormData
): Promise<FormState & { result?: CsvImportResult }> {
  try {
    const admin = await requireAdminAction();
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return { message: "Choose a CSV file." };
    if (file.size > 3 * 1024 * 1024) return { message: "CSV files can be up to 3 MB." };
    const dryRun = fd.get("apply") !== "on";
    const result = await importOffersCsv(await file.text(), dryRun, admin);
    return { ok: !result.errors.length, result };
  } catch (e) {
    return failure(e);
  }
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------
export async function uploadMediaAction(_prev: FormState & { url?: string }, fd: FormData): Promise<FormState & { url?: string }> {
  try {
    const admin = await requireAdminAction();
    const file = fd.get("file");
    if (!(file instanceof File)) return { message: "Choose an image." };
    const { url, path } = await uploadImage(file);
    await writeAudit(admin, { action: "create", entity: "media", entityId: path, summary: `Uploaded ${path}`, after: { url } });
    return { ok: true, message: "Uploaded.", url };
  } catch (e) {
    return failure(e);
  }
}

export async function deleteMediaAction(path: string): Promise<FormState> {
  try {
    const admin = await requireAdminAction();
    if (!/^uploads\/[A-Za-z0-9/_.-]+$/.test(path) || path.includes("..")) throw new Error("Invalid file.");
    const { error } = await serviceClient().storage.from(MEDIA_BUCKET).remove([path]);
    if (error) throw new Error(error.message);
    await writeAudit(admin, { action: "delete", entity: "media", entityId: path, summary: `Deleted ${path}` });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}
