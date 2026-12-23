import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllCompoundSlugs } from "@/lib/catalog";
import { buildMetadata, resolveSeo } from "@/lib/mydailykit";
import {
  getAllPhdCategories,
  getPhdCategory,
} from "@/lib/phd-knowledge";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const res = await getAllPhdCategories();
  return (res?.categories ?? []).map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPhdCategory(slug);
  if (!data?.category) {
    return buildMetadata(null, {
      title: "Category not found — Discount Peptides",
      description: "Requested research peptide category could not be found.",
      path: `/categories/${slug}`,
      noIndex: true,
    });
  }

  const routePath = `/categories/${data.category.slug}`;
  const seo = await resolveSeo(routePath);
  return buildMetadata(seo, {
    title: `${data.category.name} — Research Overview & Studies | Discount Peptides`,
    description:
      data.category.shortDescription ||
      `Verified scientific overview, evidence ratings, and peer-reviewed studies for ${data.category.name}.`,
    path: routePath,
  });
}

function evidenceTierClass(score?: number | null): string {
  if (!score) return "";
  if (score >= 4) return "is-high";
  if (score >= 3) return "is-mid";
  return "is-low";
}

export default async function CategoryDetailPage({
  params,
}: CategoryPageProps) {
  const { slug } = await params;
  const data = await getPhdCategory(slug);
  if (!data?.category) notFound();

  const { category, attribution } = data;
  const catalogSlugSet = new Set(await getAllCompoundSlugs());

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

        <div style={{ marginBottom: 14 }}>
          <Link
            href="/categories"
            style={{
              fontFamily: "var(--font-display, 'Dosis', sans-serif)",
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: "0.05em",
              textTransform: "uppercase",
              color: "var(--sage-deep, #6ee7b7)",
              textDecoration: "none",
            }}
          >
            &larr; All Research Categories
          </Link>
        </div>

        <section className="phd-cat-hero">
          <p className="phd-eyebrow">
            Research Category &middot; Scientific Overview
          </p>
          <h1>{category.name}</h1>
          {category.shortDescription && (
            <p className="phd-cat-short">{category.shortDescription}</p>
          )}
          {category.longDescription && (
            <p className="phd-cat-long">{category.longDescription}</p>
          )}
        </section>

        {Array.isArray(category.peptides) && category.peptides.length > 0 && (
          <section aria-labelledby="catPeptidesHeading">
            <h2 id="catPeptidesHeading" className="phd-subhead">
              Compounds in This Research Area ({category.peptides.length})
            </h2>
            <div className="phd-cat-peptide-grid">
              {category.peptides.map((pep) => {
                const inCatalog = catalogSlugSet.has(pep.slug.toLowerCase());
                return (
                  <article key={pep.slug} className="phd-cat-peptide-card">
                    <div className="phd-mono-header" style={{ marginBottom: 4 }}>
                      <div>
                        <h3 className="phd-mono-name" style={{ fontSize: 19 }}>
                          {pep.name}
                        </h3>
                        {pep.shortName && (
                          <p className="phd-mono-short">{pep.shortName}</p>
                        )}
                      </div>
                      <div className="phd-badges">
                        {pep.evidenceTier && (
                          <span
                            className={`phd-tier-badge ${evidenceTierClass(
                              pep.evidenceScore
                            )}`}
                          >
                            {pep.evidenceTier}
                          </span>
                        )}
                        {typeof pep.evidenceScore === "number" && (
                          <span className="phd-score-pill">
                            {pep.evidenceScore}/5
                          </span>
                        )}
                      </div>
                    </div>

                    {pep.plainEnglish?.whatItIs ? (
                      <p
                        style={{
                          margin: 0,
                          fontSize: 13.5,
                          lineHeight: 1.55,
                          color: "var(--ink-soft, #9bb5aa)",
                        }}
                      >
                        {pep.plainEnglish.whatItIs}
                      </p>
                    ) : pep.description ? (
                      <p
                        style={{
                          margin: 0,
                          fontSize: 13.5,
                          lineHeight: 1.55,
                          color: "var(--ink-soft, #9bb5aa)",
                        }}
                      >
                        {pep.description}
                      </p>
                    ) : null}

                    {pep.regulatoryNotice && (
                      <div
                        className={`phd-reg-notice${
                          pep.isFdaApproved ? " is-approved" : ""
                        }`}
                        style={{ margin: "4px 0 0", fontSize: 12 }}
                      >
                        {pep.regulatoryNotice}
                      </div>
                    )}

                    <div className="phd-cat-peptide-actions">
                      {inCatalog && (
                        <Link
                          href={`/peptides/${pep.slug}`}
                          className="phd-btn-primary"
                        >
                          Compare Vendor Prices &rarr;
                        </Link>
                      )}
                      <a
                        href={pep.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="phd-btn-secondary"
                      >
                        Full Monograph &#8599;
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {Array.isArray(category.studies) && category.studies.length > 0 && (
          <section
            aria-labelledby="catStudiesHeading"
            style={{ marginBottom: 28 }}
          >
            <h2 id="catStudiesHeading" className="phd-subhead">
              Related Peer-Reviewed Studies ({category.studies.length})
            </h2>
            <div className="phd-studies-list">
              {category.studies.map((study) => (
                <div key={study.slug || study.title} className="phd-study-card">
                  <div className="phd-study-meta">
                    {study.evidenceLevel && (
                      <span className="phd-study-pill">
                        {study.evidenceLevel}
                      </span>
                    )}
                    {study.studyType && <span>{study.studyType}</span>}
                    {study.journal && <span>{study.journal}</span>}
                    {study.publicationDate && (
                      <span>{study.publicationDate}</span>
                    )}
                  </div>
                  <p className="phd-study-title">{study.title}</p>
                  {study.primaryOutcome && (
                    <p className="phd-study-outcome">
                      <strong>Primary outcome:</strong> {study.primaryOutcome}
                    </p>
                  )}
                  <div className="phd-study-links">
                    {study.externalUrl && (
                      <a
                        href={study.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {study.doi
                          ? `PubMed / DOI (${study.doi})`
                          : "View Source"}{" "}
                        &#8599;
                      </a>
                    )}
                    {study.url && (
                      <a
                        href={study.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Study summary on Peptide Health Digest &#8599;
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <footer className="phd-attribution">
          <div className="phd-attribution-top">
            <a href={category.url} target="_blank" rel="noopener noreferrer">
              Scientific data by {attribution.source} &mdash; {category.name}{" "}
              Hub &#8599;
            </a>
            {attribution.lastReviewed && (
              <span>Reviewed {attribution.lastReviewed}</span>
            )}
          </div>
          <p>{attribution.disclaimer}</p>
        </footer>
      </div>
    </div>
  );
}
