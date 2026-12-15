import Link from "next/link";
import type {
  PhdAttribution,
  PhdMatchResponse,
  PhdPeptideMonograph,
} from "@/lib/phd-knowledge";

interface PhdResearchSectionProps {
  data: PhdMatchResponse | null;
}

function evidenceTierClass(score?: number | null): string {
  if (!score) return "";
  if (score >= 4) return "is-high";
  if (score >= 3) return "is-mid";
  return "is-low";
}

function EvidenceScoreMeter({ score }: { score?: number | null }) {
  if (typeof score !== "number" || score < 1) return null;
  const clamped = Math.max(1, Math.min(5, Math.round(score)));
  return (
    <span
      className="phd-score-pill"
      aria-label={`Evidence score ${clamped} out of 5`}
    >
      <span>Evidence {clamped}/5</span>
      <span className="phd-score-dots" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className={`phd-score-dot${n <= clamped ? " filled" : ""}`}
          />
        ))}
      </span>
    </span>
  );
}

function MonographCard({
  peptide,
  attribution,
  isBlend,
}: {
  peptide: PhdPeptideMonograph;
  attribution: PhdAttribution;
  isBlend: boolean;
}) {
  const specs: Array<{ label: string; value: string; wide?: boolean }> = [];
  if (peptide.aminoAcids)
    specs.push({ label: "Amino Acids", value: peptide.aminoAcids });
  if (peptide.molecularMass)
    specs.push({ label: "Molecular Mass", value: peptide.molecularMass });
  if (peptide.formula)
    specs.push({ label: "Molecular Formula", value: peptide.formula });
  if (peptide.casNumber)
    specs.push({ label: "CAS Number", value: peptide.casNumber });
  if (peptide.biologicalHalfLife)
    specs.push({
      label: "Biological Half-Life",
      value: peptide.biologicalHalfLife,
      wide: !peptide.casNumber,
    });
  if (peptide.sequence)
    specs.push({ label: "Sequence", value: peptide.sequence, wide: true });

  const hasReceptors =
    Array.isArray(peptide.targetReceptors) &&
    peptide.targetReceptors.length > 0;
  const hasPlainEnglish = Boolean(
    peptide.plainEnglish?.whatItIs ||
      peptide.plainEnglish?.whatEvidenceShows ||
      peptide.plainEnglish?.whatWeDontKnow
  );
  const hasStudies = Array.isArray(peptide.studies) && peptide.studies.length > 0;
  const hasCitations =
    Array.isArray(peptide.citations) && peptide.citations.length > 0;
  const hasFaqs = Array.isArray(peptide.faqs) && peptide.faqs.length > 0;
  const hasCategories =
    Array.isArray(peptide.categories) && peptide.categories.length > 0;

  return (
    <article className="phd-monograph">
      <div className="phd-mono-header">
        <div>
          <h3 className="phd-mono-name">
            {peptide.name}
            {isBlend ? " — Component Monograph" : ""}
          </h3>
          {peptide.shortName && (
            <p className="phd-mono-short">{peptide.shortName}</p>
          )}
        </div>
        <div className="phd-badges">
          {peptide.evidenceTier && (
            <span
              className={`phd-tier-badge ${evidenceTierClass(
                peptide.evidenceScore
              )}`}
            >
              {peptide.evidenceTier}
            </span>
          )}
          <EvidenceScoreMeter score={peptide.evidenceScore} />
        </div>
      </div>

      {peptide.regulatoryNotice && (
        <aside
          className={`phd-reg-notice${
            peptide.isFdaApproved ? " is-approved" : ""
          }`}
        >
          <strong>
            {peptide.isFdaApproved
              ? "FDA Regulatory Status"
              : "Regulatory Notice"}
          </strong>
          {peptide.regulatoryNotice}
        </aside>
      )}

      {hasPlainEnglish && (
        <div className="phd-plain-grid">
          {peptide.plainEnglish?.whatItIs && (
            <div className="phd-plain-card">
              <h4>What It Is</h4>
              <p>{peptide.plainEnglish.whatItIs}</p>
            </div>
          )}
          {peptide.plainEnglish?.whatEvidenceShows && (
            <div className="phd-plain-card">
              <h4>What the Evidence Shows</h4>
              <p>{peptide.plainEnglish.whatEvidenceShows}</p>
            </div>
          )}
          {peptide.plainEnglish?.whatWeDontKnow && (
            <div className="phd-plain-card">
              <h4>What We Don&apos;t Know</h4>
              <p>{peptide.plainEnglish.whatWeDontKnow}</p>
            </div>
          )}
        </div>
      )}

      {(specs.length > 0 || hasReceptors) && (
        <>
          <h4 className="phd-subhead">Technical Specifications</h4>
          <dl className="phd-specs-grid">
            {specs.map((spec) => (
              <div
                key={spec.label}
                className={`phd-spec-item${spec.wide ? " is-wide" : ""}`}
              >
                <dt>{spec.label}</dt>
                <dd>{spec.value}</dd>
              </div>
            ))}
            {hasReceptors && (
              <div className="phd-spec-item is-wide">
                <dt>Target Receptors &amp; Pathways</dt>
                <dd>
                  <div className="phd-tags">
                    {peptide.targetReceptors!.map((r) => (
                      <span key={r} className="phd-tag">
                        {r}
                      </span>
                    ))}
                  </div>
                </dd>
              </div>
            )}
          </dl>
        </>
      )}

      {hasCategories && (
        <div style={{ marginBottom: 18 }}>
          <h4 className="phd-subhead">Research Categories</h4>
          <div className="phd-tags">
            {peptide.categories!.map((cat) => (
              <Link
                key={cat.slug}
                href={`/categories/${cat.slug}`}
                className="phd-tag"
              >
                {cat.name} &rarr;
              </Link>
            ))}
          </div>
        </div>
      )}

      {hasStudies && (
        <>
          <h4 className="phd-subhead">Linked Peer-Reviewed Studies</h4>
          <div className="phd-studies-list">
            {peptide.studies!.map((study) => (
              <div key={study.slug || study.title} className="phd-study-card">
                <div className="phd-study-meta">
                  {study.evidenceLevel && (
                    <span className="phd-study-pill">{study.evidenceLevel}</span>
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
                      {study.doi ? `PubMed / DOI (${study.doi})` : "View Source"}{" "}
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
        </>
      )}

      {hasCitations && (
        <>
          <h4 className="phd-subhead">Primary PubMed &amp; FDA Citations</h4>
          <ul className="phd-citations-list">
            {peptide.citations!.map((cit) => (
              <li key={`${cit.url}-${cit.label}`}>
                <a href={cit.url} target="_blank" rel="noopener noreferrer">
                  {cit.label} &#8599;
                </a>
                {cit.identifier && (
                  <span className="phd-citation-id">{cit.identifier}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {hasFaqs && (
        <>
          <h4 className="phd-subhead">Frequently Asked Questions</h4>
          <div className="phd-faq-list">
            {peptide.faqs!.map((faq) => (
              <details key={faq.question} className="phd-faq-item">
                <summary>{faq.question}</summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </>
      )}

      <footer className="phd-attribution">
        <div className="phd-attribution-top">
          <a href={peptide.url} target="_blank" rel="noopener noreferrer">
            Scientific data by Peptide Health Digest &mdash; Full {peptide.name}{" "}
            Monograph &#8599;
          </a>
          {attribution.lastReviewed && (
            <span>Reviewed {attribution.lastReviewed}</span>
          )}
        </div>
        <p>{attribution.disclaimer}</p>
      </footer>
    </article>
  );
}

export default function PhdResearchSection({ data }: PhdResearchSectionProps) {
  if (!data || !data.matched || !Array.isArray(data.peptides) || data.peptides.length === 0) {
    return null;
  }

  const isBlend = data.peptides.length > 1;

  return (
    <section
      className="phd-research"
      aria-labelledby="phdResearchHeading"
      id="scientific-research"
    >
      <div className="phd-research-head">
        <div>
          <p className="phd-eyebrow">
            Peptide Health Digest &middot; Verified Scientific Monograph
          </p>
          <h2 id="phdResearchHeading" className="phd-title">
            Scientific Research &amp; Evidence
          </h2>
          {isBlend && (
            <p className="phd-blend-note">
              This blend contains {data.peptides.length} matched research
              compounds. Individual monographs and evidence ratings are shown
              below.
            </p>
          )}
        </div>
      </div>

      {data.peptides.map((entry) => (
        <MonographCard
          key={entry.peptide.slug}
          peptide={entry.peptide}
          attribution={data.attribution}
          isBlend={isBlend}
        />
      ))}
    </section>
  );
}
