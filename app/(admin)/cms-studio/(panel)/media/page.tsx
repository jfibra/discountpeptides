import type { Metadata } from "next";
import { CopyUrl, MediaDelete, MediaUpload } from "@/components/admin/MediaTools";
import { requireAdmin } from "@/lib/admin/auth";
import { MEDIA_BUCKET } from "@/lib/admin/media";
import { serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Media" };

export default async function MediaPage() {
  await requireAdmin();
  const storage = serviceClient().storage.from(MEDIA_BUCKET);
  const { data: months } = await storage.list("uploads", { limit: 100, sortBy: { column: "name", order: "desc" } });
  const files: { path: string; url: string; size: number; at: string }[] = [];
  for (const m of (months || []).filter((x) => !x.id)) {
    const { data } = await storage.list(`uploads/${m.name}`, { limit: 500, sortBy: { column: "created_at", order: "desc" } });
    for (const f of data || []) {
      if (!f.id) continue;
      const path = `uploads/${m.name}/${f.name}`;
      files.push({ path, url: storage.getPublicUrl(path).data.publicUrl, size: Number(f.metadata?.size || 0), at: String(f.created_at || "") });
    }
  }
  return (
    <>
      <div className="a-head">
        <div>
          <h1>Media</h1>
          <p>Images in Supabase Storage (bucket “media”, public read; only the admin can upload). PNG, JPG, WebP, GIF or AVIF, up to 5 MB. Vendor logos can also be uploaded on the vendor&apos;s page.</p>
        </div>
      </div>
      <section className="a-panel"><MediaUpload /></section>
      {files.length ? (
        <div className="a-media">
          {files.map((f) => (
            <figure key={f.path}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt="" loading="lazy" />
              <figcaption>{f.path.split("/").pop()} · {Math.round(f.size / 1024)} KB</figcaption>
              <span className="a-actions"><CopyUrl url={f.url} /><MediaDelete path={f.path} /></span>
            </figure>
          ))}
        </div>
      ) : <p className="a-muted">No images yet.</p>}
    </>
  );
}
