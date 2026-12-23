import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CopyForm } from "@/components/admin/CopyForm";
import { requireAdmin } from "@/lib/admin/auth";
import { serviceClient } from "@/lib/supabase/service";

export const metadata: Metadata = { title: "Edit copy" };

export default async function CopyEdit({ params }: { params: Promise<{ key: string }> }) {
  const admin = await requireAdmin();
  const { key } = await params;
  const { data: row } = await serviceClient().from("site_copy").select("*").eq("key", decodeURIComponent(key)).maybeSingle();
  if (!row) notFound();
  return (
    <>
      <div className="a-head">
        <div>
          <div className="a-crumb"><a href={`${admin.base}/copy`}>Site copy</a> / {row.page}</div>
          <h1>{row.label}</h1>
          <p><code>{row.key}</code> · {row.format === "json" ? "list" : row.format}</p>
        </div>
      </div>
      <CopyForm copyKey={row.key} format={row.format} content={row.content} enabled={row.enabled} />
    </>
  );
}
