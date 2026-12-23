import type { Metadata } from "next";
import LegacyPageShell from "@/components/LegacyPageShell";
import { getLegacyPage } from "@/lib/cms/render";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/privacy");
  return buildMetadata(seo, {
    title: "Privacy — Discount Peptides",
    description: "What Discount Peptides collects, why, and how to change your cookie choice.",
    path: "/privacy",
  });
}

export default async function PrivacyPage() {
  const page = await getLegacyPage("privacy.html");
  return (
    <LegacyPageShell
      pageKey="privacy"
      styles={page.styles}
      bodyHtml={page.bodyHtml}
      inlineScripts={page.inlineScripts}
      externalScripts={page.externalScripts}
    />
  );
}
