import type { Metadata } from "next";
import LegacyPageShell from "@/components/LegacyPageShell";
import { getLegacyPage } from "@/lib/cms/render";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/origin-coa-guide");
  return buildMetadata(seo, {
    title: "Origin & COA Guide — Discount Peptides",
    description:
      "How Discount Peptides labels research peptide vendors as US-Made, CN API · US Vial, CN-Made or EU-Made (our assumption from public info), how the 95–100% purity bars work, and how to check a vendor's COA.",
    path: "/origin-coa-guide",
  });
}

export default async function OriginCoaGuidePage() {
  const page = await getLegacyPage("origin-coa-guide.html");
  return (
    <LegacyPageShell
      pageKey="origin-coa-guide"
      styles={page.styles}
      bodyHtml={page.bodyHtml}
      inlineScripts={page.inlineScripts}
      externalScripts={page.externalScripts}
    />
  );
}
