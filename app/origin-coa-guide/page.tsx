import type { Metadata } from "next";
import LegacyPageShell from "@/components/LegacyPageShell";
import { extractLegacyPage } from "@/lib/legacy-page";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/origin-coa-guide");
  return buildMetadata(seo, {
    title: "Origin & COA Verification Guide — Discount Peptides",
    description:
      "How Discount Peptides classifies US-Made, CN API · US Vial, CN-Made and EU-Made research peptide vendors, how the 95–100% purity bars work, and the origin & COA audit of every tracked supplier.",
    path: "/origin-coa-guide",
  });
}

export default function OriginCoaGuidePage() {
  const page = extractLegacyPage("origin-coa-guide.html");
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
