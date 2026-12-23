import type { Metadata } from "next";
import LegacyPageShell from "@/components/LegacyPageShell";
import { getLegacyPage } from "@/lib/cms/render";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/");
  return buildMetadata(seo, {
    title: "Discount Peptides — Compare Research Peptide Prices Across Many Vendors",
    description:
      "Compare research-use-only peptide prices across many vendors on one page. Prices checked daily, with new vendors added regularly.",
    path: "/",
  });
}

export default async function HomePage() {
  const page = await getLegacyPage("index.html");
  return (
    <LegacyPageShell
      pageKey="home"
      styles={page.styles}
      bodyHtml={page.bodyHtml}
      inlineScripts={page.inlineScripts}
      externalScripts={page.externalScripts}
    />
  );
}
