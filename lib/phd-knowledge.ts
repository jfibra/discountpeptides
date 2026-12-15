// Server-only client for the Peptide Health Digest Partner Knowledge API.
// NEVER import this module from a Client Component ("use client").

if (typeof window !== "undefined") {
  throw new Error("lib/phd-knowledge.ts must only be used on the server.");
}

export interface PhdPlainEnglish {
  whatItIs?: string | null;
  whatEvidenceShows?: string | null;
  whatWeDontKnow?: string | null;
}

export interface PhdCategoryRef {
  slug: string;
  name: string;
}

export interface PhdResearchContext {
  speciesOrPopulation?: string | null;
  routeStudied?: string | null;
  researchDoseOrArm?: string | null;
  safetyConcerns?: string | null;
}

export interface PhdCitation {
  label: string;
  identifier?: string | null;
  url: string;
}

export interface PhdFaq {
  question: string;
  answer: string;
}

export interface PhdStudy {
  slug: string;
  title: string;
  evidenceLevel?: string | null;
  studyType?: string | null;
  journal?: string | null;
  publicationDate?: string | null;
  primaryOutcome?: string | null;
  doi?: string | null;
  externalUrl?: string | null;
  url: string;
}

export interface PhdKnowledgeArticle {
  slug: string;
  title: string;
  summary?: string | null;
  difficulty?: string | null;
  readingTimeMinutes?: number | null;
  peptides?: Array<{ slug: string; name: string; url: string }>;
  url: string;
}

export interface PhdRelatedPeptide {
  slug: string;
  name: string;
  relationshipType?: string | null;
  notes?: string | null;
  url: string;
}

export interface PhdPeptideMonograph {
  slug: string;
  name: string;
  shortName?: string | null;
  aliases?: string[];
  researchStatus?: string | null;
  isFdaApproved?: boolean;
  evidenceTier?: string | null;
  evidenceScore?: number | null;
  aminoAcids?: string | null;
  biologicalHalfLife?: string | null;
  targetReceptors?: string[];
  description?: string | null;
  plainEnglish?: PhdPlainEnglish | null;
  regulatoryNotice?: string | null;
  categories?: PhdCategoryRef[];
  url: string;
  longDescription?: string | null;
  mechanismSummary?: string | null;
  molecularMass?: string | null;
  formula?: string | null;
  casNumber?: string | null;
  sequence?: string | null;
  administrationSummary?: string | null;
  fdaLabelUrl?: string | null;
  fdaIndication?: string | null;
  fdaLabelDosing?: string | null;
  researchContext?: PhdResearchContext | null;
  citations?: PhdCitation[];
  faqs?: PhdFaq[];
  studies?: PhdStudy[];
  knowledgeArticles?: PhdKnowledgeArticle[];
  relatedPeptides?: PhdRelatedPeptide[];
  updatedAt?: string | null;
}

export interface PhdMatchedPeptide {
  matchType: string;
  score: number;
  peptide: PhdPeptideMonograph;
}

export interface PhdAttribution {
  source: string;
  website: string;
  editorialPolicyUrl?: string | null;
  lastReviewed?: string | null;
  reviewedBy?: string | null;
  disclaimer: string;
}

export interface PhdCategorySummary {
  slug: string;
  name: string;
  shortDescription?: string | null;
  longDescription?: string | null;
  url: string;
}

export interface PhdCategoryDetail extends PhdCategorySummary {
  peptides: PhdPeptideMonograph[];
  studies: PhdStudy[];
  knowledgeArticles?: PhdKnowledgeArticle[];
}

export interface PhdMatchResponse {
  query: {
    product: string | null;
    category: string | null;
  };
  matched: boolean;
  peptides: PhdMatchedPeptide[];
  category: PhdCategoryDetail | null;
  attribution: PhdAttribution;
}

export interface PhdCategoriesListResponse {
  total: number;
  categories: PhdCategorySummary[];
  attribution: PhdAttribution;
}

export interface PhdCategoryResponse {
  category: PhdCategoryDetail;
  attribution: PhdAttribution;
}

export interface PhdPeptidesListResponse {
  total: number;
  peptides: PhdPeptideMonograph[];
  attribution: PhdAttribution;
}

export interface PhdPeptideDetailResponse {
  peptide: PhdPeptideMonograph;
  attribution: PhdAttribution;
}

export interface PhdArticlesResponse {
  total: number;
  articles: PhdKnowledgeArticle[];
  attribution: PhdAttribution;
}

const REQUEST_TIMEOUT_MS = 4000;
const BUILD_TIMEOUT_MS = 10000;
const REVALIDATE_SECONDS = 3600;

function getPhdConfig() {
  const apiUrl = String(
    process.env.PHD_API_URL || "https://peptidehealthdigest.com"
  ).replace(/\/+$/, "");
  const apiKey = process.env.PHD_API_KEY || "";
  const partnerDomain =
    process.env.PHD_PARTNER_DOMAIN || "discountpeptides.vercel.app";

  return {
    apiUrl,
    apiKey,
    partnerDomain,
    configured: Boolean(apiUrl && apiKey),
  };
}

async function phdFetchOnce<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      headers,
      next: { revalidate: REVALIDATE_SECONDS },
      signal: controller.signal,
    });

    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function phdFetch<T>(endpoint: string): Promise<T | null> {
  const { apiUrl, apiKey, partnerDomain, configured } = getPhdConfig();
  if (!configured) return null;

  const isBuild = process.env.NEXT_PHASE === "phase-production-build";
  const timeoutMs = isBuild ? BUILD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
  const url = `${apiUrl}${endpoint}`;
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "X-PHD-Domain": partnerDomain,
    Accept: "application/json",
  };

  const first = await phdFetchOnce<T>(url, headers, timeoutMs);
  if (first !== null || !isBuild) return first;

  // One brief retry during static generation bursts to avoid cold-start timeouts
  await new Promise((r) => setTimeout(r, 400));
  return phdFetchOnce<T>(url, headers, timeoutMs);
}

export async function matchProductKnowledge(
  productName: string,
  category?: string
): Promise<PhdMatchResponse | null> {
  const params = new URLSearchParams();
  if (productName) params.set("product", productName);
  if (category) params.set("category", category);
  if (!params.toString()) return null;

  return phdFetch<PhdMatchResponse>(
    `/api/v1/knowledge/match?${params.toString()}`
  );
}

export async function getAllPhdPeptides(): Promise<PhdPeptidesListResponse | null> {
  return phdFetch<PhdPeptidesListResponse>("/api/v1/knowledge/peptides");
}

export async function getPhdPeptide(
  slug: string
): Promise<PhdPeptideDetailResponse | null> {
  if (!slug) return null;
  return phdFetch<PhdPeptideDetailResponse>(
    `/api/v1/knowledge/peptides/${encodeURIComponent(slug)}`
  );
}

export async function getAllPhdCategories(): Promise<PhdCategoriesListResponse | null> {
  return phdFetch<PhdCategoriesListResponse>("/api/v1/knowledge/categories");
}

export async function getPhdCategory(
  slug: string
): Promise<PhdCategoryResponse | null> {
  if (!slug) return null;
  return phdFetch<PhdCategoryResponse>(
    `/api/v1/knowledge/categories/${encodeURIComponent(slug)}`
  );
}

export async function getPhdArticles(
  peptideSlug?: string
): Promise<PhdArticlesResponse | null> {
  const query = peptideSlug
    ? `?peptide=${encodeURIComponent(peptideSlug)}`
    : "";
  return phdFetch<PhdArticlesResponse>(`/api/v1/knowledge/articles${query}`);
}
