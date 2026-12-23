import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BulkAddOffers, OffersTable } from "@/components/admin/OffersEditor";
import { DeleteRecordButton, RecordForm } from "@/components/admin/RecordForm";
import { requireAdmin } from "@/lib/admin/auth";
import { ENTITIES, isEntityKey } from "@/lib/admin/entities";
import { loadOffers, vendorOptions } from "@/lib/admin/queries";
import { getRecord, refOptions } from "@/lib/admin/records";
import { serviceClient } from "@/lib/supabase/service";

type Props = { params: Promise<{ entity: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { entity, id } = await params;
  if (!isEntityKey(entity)) return { title: "Not found" };
  return { title: id === "new" ? `New ${ENTITIES[entity].singular}` : ENTITIES[entity].label };
}

const NEW_DEFAULTS: Record<string, Record<string, unknown>> = {
  categories: { visible: true, sort_order: 0 },
  compounds: { visible: true, sort_order: 0, formats: ["Vial"] },
  vendors: { visible: true, sort_order: 0, currency: "USD", affiliate_status: "not_applied", origin: "pending", coa_status: "pending", extra_links: [], config_extra: {} },
  sales: { visible: true, sort_order: 0 },
  seo: { noindex: false },
  redirects: { enabled: true, status_code: 308 },
};

export default async function EntityEdit({ params, searchParams }: Props) {
  const { entity, id } = await params;
  if (!isEntityKey(entity)) notFound();
  const admin = await requireAdmin();
  const def = ENTITIES[entity];
  const isNew = id === "new";
  const record = isNew ? null : await getRecord(entity, id);
  if (!isNew && !record) notFound();
  const sp = await searchParams;
  const options = await refOptions();
  const title = isNew ? `New ${def.singular}` : String(record![def.titleField] ?? def.singular);

  let cascade = "";
  if (record && (entity === "compounds" || entity === "vendors")) {
    const col = entity === "compounds" ? "compound_id" : "vendor_id";
    const { count } = await serviceClient().from("offers").select("id", { count: "exact", head: true }).eq(col, id);
    cascade = ` This also deletes its ${count ?? 0} offer(s)${entity === "vendors" ? " and sales banners" : ""}.`;
  }

  const showOffers = entity === "compounds" && record;
  const [offers, vendors] = showOffers ? await Promise.all([loadOffers({ compoundId: id, staleDays: 7 }), vendorOptions()]) : [[], []];

  return (
    <>
      <div className="a-head">
        <div>
          <div className="a-crumb"><a href={`${admin.base}/${entity}`}>{def.label}</a> /</div>
          <h1>{title}</h1>
          {entity === "compounds" && record && (
            <p>
              Public page: <a href={`/peptides/${record.slug}`} target="_blank" rel="noreferrer">/peptides/{String(record.slug)}</a>
            </p>
          )}
          {entity === "vendors" && record && (
            <p><a href={`${admin.base}/offers?vendor=${id}`}>See this vendor&apos;s offers →</a></p>
          )}
        </div>
        {record && <DeleteRecordButton entity={entity} id={id} confirmText={`Delete ${def.singular} "${title}"?${cascade} This can't be undone (the audit log keeps a copy).`} />}
      </div>
      {sp.saved && <p className="a-note ok" role="status">Saved. The site shows the change on the next page load.</p>}
      {entity === "vendors" && admin.role !== "owner" && (
        <p className="a-note warn">Affiliate links and codes can only be changed by an owner.</p>
      )}
      <RecordForm
        key={String(record?.updated_at ?? "new")}
        entity={entity}
        id={isNew ? null : id}
        fields={def.fields}
        values={record ?? NEW_DEFAULTS[entity] ?? {}}
        options={options}
        role={admin.role}
      />
      {showOffers && (
        <>
          <h2 style={{ marginTop: 28 }}>Offers ({offers.length})</h2>
          <OffersTable offers={offers} vendors={vendors} showCompound={false} staleDays={7} base={admin.base} />
          <div style={{ height: 16 }} />
          <BulkAddOffers compoundId={id} vendors={vendors} formats={(record!.formats as string[]) || []} />
        </>
      )}
    </>
  );
}
