export type OpenAlexAuthorship = {
  name: string;
  orcid: string | null;
};

export type OpenAlexWork = {
  openalexId: string;
  doi: string | null;
  title: string;
  year: number | null;
  venue: string;
  citationCount: number;
  countsByYear: { year: number; cited_by_count: number }[];
  abstract: string;
  field: string;
  fieldId: string;
  landingUrl: string;
  retracted: boolean;
  authors: OpenAlexAuthorship[];
  topicId: string;
  topicName: string;
  subfield: string;
  oaUrl: string;
};

export type PriorArt = {
  openalexId: string;
  title: string;
  year: number | null;
  doi: string | null;
  url: string;
};

const PRIOR_TITLE = /replicat|comment|reply|reanalysis|re-analysis|corrigend|critique|response to|respuesta|réplica|comentari/i;

export function reconstructAbstract(index: Record<string, number[]> | null | undefined): string {
  if (!index) return "";
  const pairs: [number, string][] = [];
  for (const [word, positions] of Object.entries(index)) {
    if (!Array.isArray(positions)) continue;
    for (const position of positions) {
      if (typeof position === "number") pairs.push([position, word]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map((p) => p[1]).join(" ").replace(/\s+([,.;:!?])/g, "$1");
}

export function citationVelocity(counts: { year: number; cited_by_count: number }[], nowYear: number): number {
  return counts.filter((c) => c.year >= nowYear - 1).reduce((sum, c) => sum + (c.cited_by_count || 0), 0);
}

type RawWork = {
  id?: string;
  display_name?: string;
  title?: string;
  publication_year?: number;
  doi?: string;
  cited_by_count?: number;
  is_retracted?: boolean;
  abstract_inverted_index?: Record<string, number[]> | null;
  counts_by_year?: { year: number; cited_by_count: number }[];
  primary_location?: {
    landing_page_url?: string | null;
    source?: { display_name?: string };
    doi?: string;
  };
  locations?: { doi?: string | null; landing_page_url?: string | null }[];
  authorships?: {
    raw_author_name?: string;
    author?: { display_name?: string; orcid?: string | null };
  }[];
  primary_topic?: {
    id?: string;
    display_name?: string;
    field?: { id?: string; display_name?: string };
    subfield?: { display_name?: string };
  };
  open_access?: { oa_url?: string | null };
};

function bareDoi(value: string | null | undefined): string | null {
  if (!value) return null;
  return value.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").trim() || null;
}

export function chooseDoi(work: RawWork, requested?: string | null): string | null {
  const want = requested ? bareDoi(requested)?.toLowerCase() : null;
  const candidates = [work.primary_location?.doi, work.doi, ...(work.locations ?? []).map((l) => l.doi)];
  const cleaned = candidates.map((c) => bareDoi(c)).filter((c): c is string => Boolean(c));
  if (want) {
    const match = cleaned.find((c) => c.toLowerCase() === want);
    if (match) return match;
  }
  return cleaned[0] ?? null;
}

export function mapWork(raw: RawWork, requestedDoi?: string | null): OpenAlexWork | null {
  const title = (raw.display_name || raw.title || "").trim();
  if (!title) return null;
  const openalexId = (raw.id ?? "").split("/").pop() ?? "";
  const fieldIdRaw = raw.primary_topic?.field?.id ?? "";
  const fieldId = fieldIdRaw.split("/").slice(-2).join("/");
  return {
    openalexId,
    doi: chooseDoi(raw, requestedDoi),
    title,
    year: raw.publication_year ?? null,
    venue: raw.primary_location?.source?.display_name ?? "",
    citationCount: raw.cited_by_count ?? 0,
    countsByYear: raw.counts_by_year ?? [],
    abstract: reconstructAbstract(raw.abstract_inverted_index),
    field: raw.primary_topic?.field?.display_name || raw.primary_topic?.subfield?.display_name || "",
    fieldId: fieldId.startsWith("fields/") ? fieldId : "",
    landingUrl: raw.primary_location?.landing_page_url || raw.open_access?.oa_url || "",
    retracted: Boolean(raw.is_retracted),
    topicId: (raw.primary_topic?.id ?? "").split("/").pop() ?? "",
    topicName: raw.primary_topic?.display_name ?? "",
    subfield: raw.primary_topic?.subfield?.display_name ?? "",
    oaUrl: raw.open_access?.oa_url ?? "",
    authors: (raw.authorships ?? []).map((a) => ({
      name: a.raw_author_name || a.author?.display_name || "Unknown",
      orcid: a.author?.orcid ? a.author.orcid.replace(/^https?:\/\/orcid\.org\//, "") : null,
    })),
  };
}

export function originalityDecision(prior: PriorArt[]): { original: boolean; matches: PriorArt[] } {
  const matches = prior.filter((p) => PRIOR_TITLE.test(p.title));
  return { original: matches.length === 0, matches };
}

export type BrowseWorksOptions = {
  q?: string;
  field?: string;
  year?: string;
  oa?: boolean;
  retracted?: boolean;
  sort?: "citations" | "recent" | "relevance";
  page?: number;
  perPage?: number;
};

export type BrowseWorksResult = {
  total: number;
  page: number;
  perPage: number;
  works: OpenAlexWork[];
};

export const WORLD_FIELDS: { id: string; es: string; en: string }[] = [
  { id: "", es: "Todas las áreas", en: "All fields" },
  { id: "27", es: "Medicina", en: "Medicine" },
  { id: "20", es: "Economía", en: "Economics" },
  { id: "17", es: "IA y Computación", en: "CS & AI" },
  { id: "32", es: "Psicología", en: "Psychology" },
  { id: "23", es: "Clima y Ambiente", en: "Environment" },
  { id: "11", es: "Biología", en: "Biology" },
  { id: "31", es: "Física", en: "Physics" },
  { id: "28", es: "Neurociencia", en: "Neuroscience" },
  { id: "33", es: "Ciencias Sociales", en: "Social Sciences" },
  { id: "22", es: "Ingeniería", en: "Engineering" },
  { id: "26", es: "Matemáticas", en: "Mathematics" },
  { id: "16", es: "Química", en: "Chemistry" },
];

export type OpenAlexClient = {
  getByDoi(doi: string): Promise<OpenAlexWork | null>;
  getById(openalexId: string): Promise<OpenAlexWork | null>;
  citing(openalexId: string, keyword: string): Promise<PriorArt[]>;
  trending(fieldId: string): Promise<OpenAlexWork[]>;
  retracted(fieldId: string): Promise<OpenAlexWork[]>;
  corpus(perPage: number): Promise<OpenAlexWork[]>;
  searchWorks(query: string): Promise<PriorArt[]>;
  browseWorks?(opts: BrowseWorksOptions): Promise<BrowseWorksResult>;
};

async function readJson(res: Response): Promise<unknown> {
  if (!res.ok) throw new Error(`OpenAlex ${res.status}`);
  return res.json();
}

export function createOpenAlex(opts: {
  mailto: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): OpenAlexClient {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = "https://api.openalex.org";
  const reqHeaders = { accept: "application/json", "user-agent": `Refuted/1.0 (https://refuted.science; mailto:${opts.mailto})` };

  function url(path: string, query: Record<string, string> = {}): string {
    const u = new URL(path.startsWith("http") ? path : `${base}${path}`);
    u.searchParams.set("mailto", opts.mailto);
    if (opts.apiKey) u.searchParams.set("api_key", opts.apiKey);
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
    return u.toString();
  }

  async function getWork(path: string, requested?: string): Promise<OpenAlexWork | null> {
    const res = await fetchImpl(url(path), { headers: reqHeaders });
    if (res.status === 404) return null;
    const json = (await readJson(res)) as RawWork;
    return mapWork(json, requested);
  }

  return {
    getByDoi(doi) {
      return getWork(`/works/https://doi.org/${encodeURIComponent(doi)}`, doi);
    },
    getById(id) {
      const key = id.replace(/^https?:\/\/openalex\.org\//, "");
      return getWork(`/works/${encodeURIComponent(key)}`);
    },
    async citing(openalexId, keyword) {
      const key = openalexId.replace(/^https?:\/\/openalex\.org\//, "");
      const res = await fetchImpl(
        url("/works", { filter: `cites:${key}`, search: keyword, "per-page": "8" }),
        { headers: reqHeaders },
      );
      const json = (await readJson(res)) as { results?: RawWork[] };
      return (json.results ?? []).map((raw) => {
        const work = mapWork(raw);
        return {
          openalexId: work?.openalexId ?? "",
          title: work?.title ?? raw.display_name ?? "",
          year: work?.year ?? null,
          doi: work?.doi ?? null,
          url: work?.landingUrl || (work?.doi ? `https://doi.org/${work.doi}` : ""),
        };
      }).filter((p) => p.title);
    },
    async trending(fieldId) {
      const res = await fetchImpl(
        url("/works", {
          filter: `primary_topic.field.id:${fieldId},from_publication_date:2024-01-01`,
          sort: "cited_by_count:desc",
          "per-page": "8",
        }),
        { headers: reqHeaders },
      );
      const json = (await readJson(res)) as { results?: RawWork[] };
      return (json.results ?? []).map((r) => mapWork(r)).filter((w): w is OpenAlexWork => Boolean(w));
    },
    async retracted(fieldId) {
      const res = await fetchImpl(
        url("/works", {
          filter: `is_retracted:true,primary_topic.field.id:${fieldId},from_publication_date:2023-01-01`,
          sort: "publication_date:desc",
          "per-page": "5",
        }),
        { headers: reqHeaders },
      );
      const json = (await readJson(res)) as { results?: RawWork[] };
      return (json.results ?? []).map((r) => mapWork(r)).filter((w): w is OpenAlexWork => Boolean(w));
    },
    async corpus(perPage) {
      const res = await fetchImpl(
        url("/works", {
          filter: "from_publication_date:2023-01-01",
          sort: "cited_by_count:desc",
          "per-page": String(Math.min(50, Math.max(1, perPage))),
        }),
        { headers: reqHeaders },
      );
      const json = (await readJson(res)) as { results?: RawWork[] };
      return (json.results ?? []).map((r) => mapWork(r)).filter((w): w is OpenAlexWork => Boolean(w));
    },
    async searchWorks(query) {
      const res = await fetchImpl(url("/works", { search: query, "per-page": "5" }), { headers: reqHeaders });
      const json = (await readJson(res)) as { results?: RawWork[] };
      return (json.results ?? []).map((raw) => {
        const work = mapWork(raw);
        return {
          openalexId: work?.openalexId ?? "",
          title: work?.title ?? "",
          year: work?.year ?? null,
          doi: work?.doi ?? null,
          url: work?.landingUrl || (work?.doi ? `https://doi.org/${work.doi}` : ""),
        };
      }).filter((item) => item.title);
    },
    async browseWorks(bopts) {
      const page = Math.max(1, Math.min(50, Math.floor(bopts.page ?? 1)));
      const perPage = Math.max(5, Math.min(25, Math.floor(bopts.perPage ?? 20)));
      const filters: string[] = ["type:article|preprint|review"];
      if (bopts.field && /^\d+$/.test(bopts.field)) {
        filters.push(`primary_topic.field.id:${bopts.field}`);
      }
      if (bopts.year === "2020-2026") filters.push("publication_year:2020-2026");
      else if (bopts.year === "2010-2019") filters.push("publication_year:2010-2019");
      else if (bopts.year === "2000-2009") filters.push("publication_year:2000-2009");
      else if (bopts.year === "<2000") filters.push("publication_year:<2000");
      else if (bopts.year && /^\d{4}$/.test(bopts.year)) filters.push(`publication_year:${bopts.year}`);
      if (bopts.oa) filters.push("is_oa:true");
      if (bopts.retracted) filters.push("is_retracted:true");

      const q: Record<string, string> = {
        filter: filters.join(","),
        page: String(page),
        "per-page": String(perPage),
        select: "id,doi,display_name,publication_year,cited_by_count,is_retracted,open_access,primary_location,authorships,primary_topic",
      };
      const searchStr = (bopts.q ?? "").trim();
      if (searchStr) q.search = searchStr;
      if (bopts.sort === "recent") q.sort = "publication_date:desc";
      else if (bopts.sort === "relevance" && searchStr) q.sort = "relevance_score:desc";
      else q.sort = "cited_by_count:desc";

      const res = await fetchImpl(url("/works", q), { headers: reqHeaders });
      const json = (await readJson(res)) as { meta?: { count?: number }; results?: RawWork[] };
      const works = (json.results ?? []).map((r) => mapWork(r)).filter((w): w is OpenAlexWork => Boolean(w));
      return { total: Number(json.meta?.count ?? works.length), page, perPage, works };
    },
  };
}

export type CrossrefNotice = { type: string; doi: string | null; label: string };

export function parseCrossrefUpdates(payload: unknown): { retractions: CrossrefNotice[]; corrections: CrossrefNotice[] } {
  const message = (payload as { message?: Record<string, unknown> } | null)?.message ?? (payload as Record<string, unknown> | null);
  const updates = Array.isArray(message?.["update-to"]) ? (message?.["update-to"] as Record<string, unknown>[]) : [];
  const notices: CrossrefNotice[] = updates.map((u) => ({
    type: String(u.type ?? u["update-type"] ?? ""),
    doi: u.DOI ? String(u.DOI) : null,
    label: String(u.label ?? u.type ?? ""),
  }));
  const retractions = notices.filter((n) => /retract/i.test(`${n.type} ${n.label}`));
  const corrections = notices.filter((n) => /correct|corrigend|erratum/i.test(`${n.type} ${n.label}`));
  return { retractions, corrections };
}

export function createCrossref(opts: { mailto: string; fetchImpl?: typeof fetch }) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  return {
    async updates(doi: string): Promise<{ retractions: CrossrefNotice[]; corrections: CrossrefNotice[] }> {
      const res = await fetchImpl(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
        headers: {
          accept: "application/json",
          "user-agent": `Refuted/0.1 (mailto:${opts.mailto})`,
        },
      });
      if (!res.ok) throw new Error(`Crossref ${res.status}`);
      return parseCrossrefUpdates(await res.json());
    },
  };
}

export type CrossrefClient = ReturnType<typeof createCrossref>;
