import type { Metadata } from "next";
import LegacyPageShell from "@/components/LegacyPageShell";
import { getLegacyPage } from "@/lib/cms/render";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/about");
  return buildMetadata(seo, {
    title: "About — Discount Peptides",
    description:
      "What Discount Peptides compares, how prices are checked, how supplier testing is described, and how affiliate commissions are kept separate from the comparison.",
    path: "/about",
  });
}

export default async function AboutPage() {
  const page = await getLegacyPage("about.html");
  return (
    <LegacyPageShell
      pageKey="about"
      styles={page.styles}
      bodyHtml={page.bodyHtml}
      inlineScripts={page.inlineScripts}
      externalScripts={page.externalScripts}
    />
  );
}
