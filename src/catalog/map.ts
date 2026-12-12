export const REPRO_HOSTS: { source: string; needle: string }[] = [
  { source: "zenodo", needle: "zenodo.org" },
  { source: "dryad", needle: "datadryad.org" },
  { source: "osf", needle: "osf.io" },
  { source: "dataverse", needle: "dataverse" },
  { source: "openicpsr", needle: "openicpsr" },
];

export type ReproLink = { source: string; url: string };

export type CatalogWork = {
  openalexId: string;
  doi: string | null;
  title: string;
  year: number | null;
  language: string;
  journal: string;
  domain: string;
  field: string;
  fieldId: string;
  subfield: string;
  topic: string;
  topicId: string;
  country: string;
  institution: string;
  citationCount: number;
  isOa: boolean;
  oaStatus: string;
  oaUrl: string;
  reproLinks: ReproLink[];
};

export type Scrutiny = "untouched" | "under_attack" | "refuted" | "survived" | "not_new";

const IN_FLIGHT = new Set(["submitted", "awaiting_runner", "pending_sandbox", "awaiting_red_team", "red_team_passed", "under_review", "conjecture"]);

export function reproLinksFromUrls(urls: string[]): ReproLink[] {
  const found: ReproLink[] = [];
  const seen = new Set<string>();
  for (const raw of urls) {
    if (!raw) continue;
    const lower = raw.toLowerCase();
    for (const host of REPRO_HOSTS) {
      if (!lower.includes(host.needle) || seen.has(host.source)) continue;
      seen.add(host.source);
      found.push({ source: host.source, url: raw });
    }
  }
  return found;
}

type RawAuthorship = {
  institutions?: { display_name?: string; country_code?: string }[];
  countries?: string[];
};

type RawLocation = { landing_page_url?: string | null; pdf_url?: string | null };

type RawWork = {
  id?: string;
  display_name?: string;
  doi?: string | null;
  publication_year?: number;
  cited_by_count?: number;
  language?: string;
  primary_location?: { source?: { display_name?: string }; landing_page_url?: string | null } | null;
  open_access?: { is_oa?: boolean; oa_status?: string; oa_url?: string | null } | null;
  authorships?: RawAuthorship[];
  locations?: RawLocation[];
  primary_topic?: {
    id?: string;
    display_name?: string;
    domain?: { display_name?: string };
    field?: { id?: string; display_name?: string };
    subfield?: { display_name?: string };
  } | null;
};

export function mapCatalogWork(raw: RawWork): CatalogWork | null {
  const title = (raw.display_name ?? "").trim();
  if (!title) return null;
  const openalexId = (raw.id ?? "").split("/").pop() ?? "";
  if (!openalexId) return null;
  const fieldIdRaw = raw.primary_topic?.field?.id ?? "";
  const fieldId = fieldIdRaw.includes("fields/") ? `fields/${fieldIdRaw.split("/").pop()}` : "";
  const first = raw.authorships?.[0];
  const institution = first?.institutions?.[0];
  const urls = [
    raw.open_access?.oa_url,
    raw.primary_location?.landing_page_url,
    ...(raw.locations ?? []).flatMap((location) => [location.landing_page_url, location.pdf_url]),
  ].filter((url): url is string => Boolean(url));
  const doi = raw.doi ? raw.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "") : null;
  return {
    openalexId,
    doi,
    title,
    year: raw.publication_year ?? null,
    language: raw.language ?? "",
    journal: raw.primary_location?.source?.display_name ?? "",
    domain: raw.primary_topic?.domain?.display_name ?? "",
    field: raw.primary_topic?.field?.display_name ?? "",
    fieldId,
    subfield: raw.primary_topic?.subfield?.display_name ?? "",
    topic: raw.primary_topic?.display_name ?? "",
    topicId: (raw.primary_topic?.id ?? "").split("/").pop() ?? "",
    country: institution?.country_code || first?.countries?.[0] || "",
    institution: institution?.display_name ?? "",
    citationCount: raw.cited_by_count ?? 0,
    isOa: Boolean(raw.open_access?.is_oa),
    oaStatus: raw.open_access?.oa_status ?? "",
    oaUrl: raw.open_access?.oa_url ?? "",
    reproLinks: reproLinksFromUrls(urls),
  };
}

export function paperScrutiny(input: {
  critiqueStatuses: string[];
  attacksSurvived: number;
  notNew: boolean;
}): { status: Scrutiny; survived: number } {
  if (input.notNew) return { status: "not_new", survived: input.attacksSurvived };
  const statuses = input.critiqueStatuses.filter((status) => status !== "author_reply");
  if (statuses.some((status) => status === "verified" || status === "disputed")) {
    return { status: "refuted", survived: input.attacksSurvived };
  }
  if (input.attacksSurvived > 0 && statuses.every((status) => status === "rejected" || status === "misstated")) {
    return { status: "survived", survived: input.attacksSurvived };
  }
  if (statuses.some((status) => IN_FLIGHT.has(status))) return { status: "under_attack", survived: input.attacksSurvived };
  return { status: "untouched", survived: 0 };
}

export function coveragePercent(checked: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((checked / total) * 1000) / 10;
}

export const DEMO_FIELDS = [
  { id: "fields/20", name: "Economics, Econometrics and Finance" },
  { id: "fields/27", name: "Medicine" },
  { id: "fields/31", name: "Physics and Astronomy" },
] as const;
