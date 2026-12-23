import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LegacyPageShell from "@/components/LegacyPageShell";
import PhdResearchSection from "@/components/PhdResearchSection";
import { getAllCompoundSlugs, getCompoundContext } from "@/lib/catalog";
import { getLegacyPage } from "@/lib/cms/render";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";
import { matchProductKnowledge } from "@/lib/phd-knowledge";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return (await getAllCompoundSlugs()).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const ctx = await getCompoundContext(slug);
  if (!ctx) {
    return buildMetadata(null, {
      title: "Compound not found — Discount Peptides",
      description: "Requested research peptide compound could not be found.",
      path: `/peptides/${slug}`,
      noIndex: true,
    });
  }
  const routePath = `/peptides/${ctx.slug}`;
  const seo = await resolveSeo(routePath, { context: ctx });
  return buildMetadata(seo, {
    title: `${ctx.name} prices — compare research vendors | Discount Peptides`,
    description: `${ctx.name} (research use only): ${ctx.vendor_prices} compared side by side, with discount codes and daily price checks.`,
    path: routePath,
  });
}

export default async function CompoundPage({ params }: PageProps) {
  const { slug } = await params;
  const ctx = await getCompoundContext(slug);
  if (!ctx) notFound();

  const [page, knowledge] = await Promise.all([
    getLegacyPage("index.html"),
    matchProductKnowledge(ctx.name),
  ]);

  return (
    <LegacyPageShell
      pageKey={`peptide-${ctx.slug}`}
      styles={page.styles}
      bodyHtml={page.bodyHtml}
      inlineScripts={page.inlineScripts}
      externalScripts={page.externalScripts}
      beforeFooter={<PhdResearchSection data={knowledge} />}
    />
  );
}
