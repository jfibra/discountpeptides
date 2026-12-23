import "server-only";
import { randomUUID } from "node:crypto";
import { serviceClient } from "@/lib/supabase/service";

export const MEDIA_BUCKET = "media";
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Detects the image type from the file's first bytes (the browser's MIME type is not trusted). No SVG. */
function sniffImage(b: Uint8Array): { ext: string; mime: string } | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return { ext: "png", mime: "image/png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (ascii(0, 4) === "GIF8") return { ext: "gif", mime: "image/gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { ext: "webp", mime: "image/webp" };
  if (ascii(4, 8) === "ftyp" && /^avi[fs]$/.test(ascii(8, 12))) return { ext: "avif", mime: "image/avif" };
  return null;
}

/** Uploads an image to Supabase Storage and returns its public URL. Throws a readable error. */
export async function uploadImage(file: File, folder = "uploads"): Promise<{ url: string; path: string }> {
  if (!file || file.size === 0) throw new Error("Choose an image to upload.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("Images can be up to 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) throw new Error("Only PNG, JPG, WebP, GIF or AVIF images can be uploaded.");
  const base = (file.name || "image").replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "image";
  const path = `${folder}/${new Date().toISOString().slice(0, 7)}/${base}-${randomUUID().slice(0, 8)}.${kind.ext}`;
  const storage = serviceClient().storage.from(MEDIA_BUCKET);
  const { error } = await storage.upload(path, bytes, { contentType: kind.mime, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return { url: storage.getPublicUrl(path).data.publicUrl, path };
}
