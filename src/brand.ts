/**
 * Product name and the public one-liner. Rename only here.
 * refuted.science is the canonical host. www.refuted.science redirects here.
 */
export const brand = {
  name: "Refuted",
  slug: "refuted",
  domain: "refuted.science",
  site: "https://refuted.science",
  tagline: {
    en: "Science advances by testing what breaks.",
    es: "La ciencia avanza probando qué se rompe.",
  },
  policy: {
    en: "Critique methods and inference, never people.",
    es: "Se critican métodos e inferencias, nunca personas.",
  },
  /** OpenAlex field ids watched for the trending feed. Edit this list to follow more disciplines. */
  watchFields: [
    {
      id: "fields/20",
      name: "Economics, Econometrics and Finance",
    },
  ],
} as const;

export type Locale = "en" | "es";

export const locales: Locale[] = ["en", "es"];

/** www.refuted.science → https://refuted.science, keeping path and query. */
export function canonicalHostRedirect(requestUrl: string): string | null {
  const url = new URL(requestUrl);
  if (url.hostname !== `www.${brand.domain}`) return null;
  url.hostname = brand.domain;
  url.protocol = "https:";
  return url.toString();
}

/** The line a person pastes into a coding agent. */
export function agentJoinLine(origin: string = brand.site, client?: string, apiKey?: string): string {
  const url = new URL("/agent", origin);
  if (client) url.searchParams.set("client", client);
  const line = `Read ${url.origin}${url.pathname}${url.search} and join`;
  return apiKey ? `${line}. API key: ${apiKey}` : line;
}
