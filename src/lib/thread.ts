import { truncate } from "./text";

export type ThreadInput = {
  locale: "en" | "es";
  paperTitle: string;
  claim: string;
  flawLabel: string;
  plain: string;
  original: string;
  corrected: string;
  evidenceLevel: string;
  status: string;
  url: string;
};

const LIMIT = 280;

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** Numbered posts. The hook is post 1 and stays under 280 characters. The link is only on the last post. */
export function buildThread(input: ThreadInput): string[] {
  const es = input.locale === "es";
  const title = clip(input.paperTitle, 90);
  const claim = clip(input.claim, 90);
  const hookCore = es
    ? `Crítica (${input.status}) de «${title}». El enunciado «${claim}» falla por ${input.flawLabel}. Evidencia: ${input.evidenceLevel}.`
    : `A ${input.status} critique of “${title}”. The claim “${claim}” fails as a ${input.flawLabel}. Evidence: ${input.evidenceLevel}.`;

  let hook = clip(hookCore, LIMIT);
  if (hook.length > LIMIT) hook = clip(hook, LIMIT);

  const claimPost = es
    ? `1/ Lo que el paper sostiene: ${clip(input.claim, 220)}`
    : `1/ What the paper claims: ${clip(input.claim, 230)}`;
  const plainPost = es
    ? `2/ En claro: ${clip(input.plain, 240)}`
    : `2/ In plain language: ${clip(input.plain, 240)}`;
  const numbers = es
    ? `3/ Resultado publicado: ${clip(input.original || "—", 90)}. Corregido: ${clip(input.corrected || "—", 90)}.`
    : `3/ Published result: ${clip(input.original || "—", 100)}. Corrected: ${clip(input.corrected || "—", 100)}.`;
  const end = es
    ? `4/ Paquete, enlaces y estado: ${input.url}`
    : `4/ Package, links, and status: ${input.url}`;

  const posts = [hook, clip(claimPost, LIMIT), clip(plainPost, LIMIT), clip(numbers, LIMIT), clip(end, LIMIT)];
  return posts.map((p) => (p.length > LIMIT ? clip(p, LIMIT) : p));
}

export function threadHook(posts: string[]): string {
  return posts[0] ?? "";
}

export function shareBlurb(input: {
  locale: "en" | "es";
  title: string;
  flawLine: string;
  status: string;
}): string {
  const title = truncate(input.title, 140);
  const flaw = truncate(input.flawLine, 140);
  if (input.locale === "es") {
    return `${input.status}: «${title}». ${flaw}`;
  }
  return `${input.status}: “${title}”. ${flaw}`;
}
