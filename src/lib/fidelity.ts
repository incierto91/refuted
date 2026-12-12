/**
 * Statement fidelity: does the targeted claim actually appear in the paper?
 * This is a lexical check, the automated cousin of Left to Solve's "misstated"
 * screen. A human reviewer still sees the pair. It fails closed on unrelated text.
 */

const STOP = new Set([
  "that", "this", "with", "from", "have", "were", "their", "about", "which", "into",
  "than", "then", "them", "they", "been", "also", "such", "only", "more", "most",
  "some", "when", "what", "your", "does", "did", "for", "and", "the", "not", "are",
  "was", "but", "its", "per", "via", "los", "las", "una", "uno", "del", "que", "con",
  "por", "para", "como", "esta", "este", "sobre", "entre", "sus", "the", "our",
]);

export function significantTokens(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4 && !STOP.has(t));
}

export function statementFidelity(targeted: string, corpus: string): { score: number; ok: boolean } {
  const claim = targeted.trim();
  const body = corpus.trim();
  if (claim.length < 12 || body.length < 12) return { score: 0, ok: false };
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  if (norm(body).includes(norm(claim)) && norm(claim).length >= 24) return { score: 1, ok: true };
  const a = significantTokens(claim);
  if (a.length < 3) return { score: 0, ok: false };
  const b = new Set(significantTokens(body));
  let hit = 0;
  for (const token of a) if (b.has(token)) hit += 1;
  const score = hit / a.length;
  return { score: Math.round(score * 1000) / 1000, ok: score >= 0.34 && hit >= 3 };
}
