import type { Metadata } from "next";
import LegacyPageShell from "@/components/LegacyPageShell";
import { extractLegacyPage } from "@/lib/legacy-page";

export const metadata: Metadata = {
  title: "Admin Reviews — Discount Peptides",
  robots: { index: false, follow: false },
};

export default function AdminReviewsPage() {
  const page = extractLegacyPage("admin-reviews.html");
  return (
    <LegacyPageShell
      pageKey="admin-reviews"
      styles={page.styles}
      bodyHtml={page.bodyHtml}
      inlineScripts={page.inlineScripts}
      externalScripts={page.externalScripts}
    />
  );
}
