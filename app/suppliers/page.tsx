import type { Metadata } from "next";
import LegacyPageShell from "@/components/LegacyPageShell";
import { extractLegacyPage } from "@/lib/legacy-page";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/suppliers");
  return buildMetadata(seo, {
    title: "Suppliers — Discount Peptides",
    description:
      "Every peptide supplier Discount Peptides compares prices from, with the shipping, payment and discount-code details we've checked.",
    path: "/suppliers",
  });
}

export default function SuppliersPage() {
  const page = extractLegacyPage("suppliers.html");
  return (
    <LegacyPageShell
      pageKey="suppliers"
      styles={page.styles}
      bodyHtml={page.bodyHtml}
      inlineScripts={page.inlineScripts}
      externalScripts={page.externalScripts}
    />
  );
}
