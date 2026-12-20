import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";
import { getAllPhdCategories } from "@/lib/phd-knowledge";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/categories");
  return buildMetadata(seo, {
    title: "Research Peptide Categories — Scientific Overviews & Studies | Discount Peptides",
    description:
      "Browse verified research peptide categories with plain-English scientific overviews, evidence ratings, and peer-reviewed studies powered by Peptide Health Digest.",
    path: "/categories",
  });
}

export default async function CategoriesIndexPage() {
  const data = await getAllPhdCategories();
  const categories = data?.categories ?? [];

  return (
    <div className="phd-cat-shell">
      <div className="phd-cat-container">
        <header className="phd-cat-nav">
          <Link href="/" className="phd-cat-brand">
            Discount Peptides
          </Link>
          <nav className="phd-cat-nav-links" aria-label="Primary navigation">
            <Link href="/">All Prices</Link>
            <Link href="/categories">Research Categories</Link>
            <Link href="/suppliers">Suppliers</Link>
            <Link href="/origin-coa-guide">Origin &amp; COA</Link>
            <Link href="/about">About</Link>
          </nav>
        </header>

        <section className="phd-cat-hero">
          <p className="phd-eyebrow">
            Peptide Health Digest &middot; Research Knowledge Hub
          </p>
          <h1>Research Peptide Categories</h1>
          <p className="phd-cat-short">
            Explore verified scientific overviews, evidence tiers, and primary
            peer-reviewed studies organized by research area.
          </p>
          <p className="phd-cat-long">
            Every category pairs educational monographs and PubMed/FDA citations
            with live vendor price comparisons across our research-use-only
            catalog.
          </p>
        </section>

        {categories.length === 0 ? (
          <div className="phd-research" style={{ maxWidth: "none" }}>
            <p style={{ margin: 0, color: "var(--ink-soft, #9bb5aa)" }}>
              Category knowledge data is temporarily unavailable.{" "}
              <Link href="/" style={{ color: "var(--sage-deep, #6ee7b7)" }}>
                Browse all peptide prices &rarr;
              </Link>
            </p>
          </div>
        ) : (
          <div className="phd-cat-grid">
            {categories.map((cat) => (
              <Link
                key={cat.slug}
                href={`/categories/${cat.slug}`}
                className="phd-cat-card"
              >
                <h2>{cat.name}</h2>
                {cat.shortDescription && <p>{cat.shortDescription}</p>}
                <span className="phd-cat-cta">
                  Explore overview &amp; studies &rarr;
                </span>
              </Link>
            ))}
          </div>
        )}

        {data?.attribution && (
          <footer className="phd-attribution">
            <div className="phd-attribution-top">
              <a
                href={data.attribution.website}
                target="_blank"
                rel="noopener noreferrer"
              >
                Scientific data by {data.attribution.source} &#8599;
              </a>
              {data.attribution.lastReviewed && (
                <span>Reviewed {data.attribution.lastReviewed}</span>
              )}
            </div>
            <p>{data.attribution.disclaimer}</p>
          </footer>
        )}
      </div>
    </div>
  );
}
