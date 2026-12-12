import { statementFidelity } from "./fidelity";
import type { OpenAlexClient } from "./openalex";
import type { FalsifiableClaim } from "./discovery";

export const PRIOR_ART_SOURCES = ["openalex", "semantic_scholar", "crossref", "arxiv"] as const;
export type PriorArtSource = (typeof PRIOR_ART_SOURCES)[number] | "google_scholar";

export type PriorArtHit = {
  source: string;
  title: string;
  doi: string | null;
  url: string | null;
  year: number | null;
  query: string;
};

export type PriorArtLog = {
  queries: string[];
  hits: PriorArtHit[];
  errors: { source: string; message: string }[];
  searched_at: string;
};

export type NoveltyStatus = "unchecked" | "novel" | "partially_known" | "not_new";

const ALLOWED = new Set<string>(PRIOR_ART_SOURCES);

export function noveltyLabel(status: NoveltyStatus, locale: "en" | "es"): string {
  if (locale === "es") {
    if (status === "novel") return "Nuevo (superó la búsqueda de antecedentes)";
    if (status === "partially_known") return "Parcialmente conocido";
    if (status === "not_new") return "No es nuevo";
    return "Antecedentes sin revisar";
  }
  if (status === "novel") return "Novel (survived prior-art checks)";
  if (status === "partially_known") return "Partially known";
  if (status === "not_new") return "Not new";
  return "Prior art not checked";
}

/** Google Scholar silence or a block is not evidence that a result is new. */
export function classifyNovelty(claims: FalsifiableClaim[], log: PriorArtLog): {
  status: NoveltyStatus;
  match: PriorArtHit | null;
  reason: string;
} {
  const allowed = log.hits.filter((hit) => ALLOWED.has(hit.source) && (hit.doi || hit.url));
  const scholarOnly = log.hits.length > 0 && allowed.length === 0 && log.hits.every((hit) => hit.source === "google_scholar");
  if (scholarOnly) return { status: "unchecked", match: null, reason: "google_scholar_not_evidence" };
  let partial: PriorArtHit | null = null;
  for (const claim of claims) {
    for (const hit of allowed) {
      const corpus = hit.title;
      const score = statementFidelity(claim.statement, corpus);
      if (score.ok && score.score >= 0.5) return { status: "not_new", match: hit, reason: "matching_claim" };
      if (score.score >= 0.25) partial = hit;
    }
  }
  if (partial) return { status: "partially_known", match: partial, reason: "related_work" };
  const completed = PRIOR_ART_SOURCES.filter((source) => !log.errors.some((error) => error.source === source));
  if (completed.length === 0) return { status: "unchecked", match: null, reason: "search_incomplete" };
  return { status: "novel", match: null, reason: "survived_prior_art_checks" };
}

export function mergeLogs(agentLog: PriorArtLog | null, serverLog: PriorArtLog): PriorArtLog {
  return {
    queries: [...(agentLog?.queries ?? []), ...serverLog.queries],
    hits: [...(agentLog?.hits ?? []), ...serverLog.hits],
    errors: [...(agentLog?.errors ?? []), ...serverLog.errors],
    searched_at: serverLog.searched_at,
  };
}

export async function runPriorArtSearch(opts: {
  query: string;
  mailto: string;
  openalex: OpenAlexClient;
  fetchImpl?: typeof fetch;
  now: Date;
}): Promise<PriorArtLog> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const log: PriorArtLog = { queries: [opts.query], hits: [], errors: [], searched_at: opts.now.toISOString() };
  try {
    const works = await opts.openalex.searchWorks(opts.query);
    for (const work of works) {
      log.hits.push({ source: "openalex", title: work.title, doi: work.doi, url: work.url || null, year: work.year, query: opts.query });
    }
  } catch (error) {
    log.errors.push({ source: "openalex", message: error instanceof Error ? error.message : "openalex" });
  }
  try {
    const url = new URL("https://api.semanticscholar.org/graph/v1/paper/search");
    url.searchParams.set("query", opts.query);
    url.searchParams.set("limit", "5");
    url.searchParams.set("fields", "title,year,externalIds,url");
    const response = await fetchImpl(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error(`Semantic Scholar ${response.status}`);
    const payload = (await response.json()) as { data?: { title?: string; year?: number; url?: string; externalIds?: { DOI?: string } }[] };
    for (const paper of payload.data ?? []) {
      if (!paper.title) continue;
      log.hits.push({
        source: "semantic_scholar",
        title: paper.title,
        doi: paper.externalIds?.DOI ?? null,
        url: paper.url ?? null,
        year: paper.year ?? null,
        query: opts.query,
      });
    }
  } catch (error) {
    log.errors.push({ source: "semantic_scholar", message: error instanceof Error ? error.message : "semantic_scholar" });
  }
  try {
    const url = new URL("https://api.crossref.org/works");
    url.searchParams.set("query", opts.query);
    url.searchParams.set("rows", "5");
    const response = await fetchImpl(url, { headers: { accept: "application/json", "user-agent": `Refuted/0.1 (mailto:${opts.mailto})` }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error(`Crossref ${response.status}`);
    const payload = (await response.json()) as { message?: { items?: { title?: string[]; DOI?: string; URL?: string; issued?: { "date-parts"?: number[][] } }[] } };
    for (const item of payload.message?.items ?? []) {
      const title = item.title?.[0];
      if (!title) continue;
      log.hits.push({
        source: "crossref",
        title,
        doi: item.DOI ?? null,
        url: item.URL ?? (item.DOI ? `https://doi.org/${item.DOI}` : null),
        year: item.issued?.["date-parts"]?.[0]?.[0] ?? null,
        query: opts.query,
      });
    }
  } catch (error) {
    log.errors.push({ source: "crossref", message: error instanceof Error ? error.message : "crossref" });
  }
  try {
    const url = new URL("https://export.arxiv.org/api/query");
    url.searchParams.set("search_query", `all:${opts.query}`);
    url.searchParams.set("max_results", "5");
    const response = await fetchImpl(url, { headers: { accept: "application/atom+xml" }, signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error(`arXiv ${response.status}`);
    const xml = await response.text();
    const titles = [...xml.matchAll(/<entry>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<id>([\s\S]*?)<\/id>/g)];
    for (const match of titles) {
      log.hits.push({
        source: "arxiv",
        title: match[1].replace(/\s+/g, " ").trim(),
        doi: null,
        url: match[2].trim(),
        year: null,
        query: opts.query,
      });
    }
  } catch (error) {
    log.errors.push({ source: "arxiv", message: error instanceof Error ? error.message : "arxiv" });
  }
  return log;
}
