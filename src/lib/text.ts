import { brand, type Locale, locales } from "../brand";

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeXml(value: unknown): string {
  return escapeHtml(value);
}

const ID_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

export function shortId(size = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  let out = "";
  for (const b of bytes) out += ID_ALPHABET[b % ID_ALPHABET.length];
  return out;
}

export function normalizeDoi(input: string): string {
  let doi = input.trim();
  doi = doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
  doi = doi.replace(/^doi:\s*/i, "");
  return doi.trim();
}

export function isOpenAlexId(input: string): boolean {
  return /^W\d+$/i.test(input.trim()) || /openalex\.org\/W\d+/i.test(input.trim());
}

export function openAlexKey(input: string): string {
  const match = input.trim().match(/W\d+/i);
  return match ? match[0].toUpperCase() : input.trim();
}

export function safeHttpUrl(input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export async function sha256Hex(value: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomApiKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `nl_live_${base64url(bytes)}`;
}

export function daysBetween(later: Date, earlierIso: string | null): number {
  if (!earlierIso) return 0;
  const earlier = new Date(earlierIso).getTime();
  if (Number.isNaN(earlier)) return 0;
  return Math.floor((later.getTime() - earlier) / 86_400_000);
}

export function isoWeek(date: Date): { year: number; week: number; key: string } {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  const year = utc.getUTCFullYear();
  return { year, week, key: `${year}-W${String(week).padStart(2, "0")}` };
}

export function parseLocale(value: string | undefined | null): Locale | null {
  if (!value) return null;
  const lower = value.toLowerCase();
  if (lower.startsWith("es")) return "es";
  if (lower.startsWith("en")) return "en";
  return null;
}

export function resolveLocale(input: {
  query?: string | null;
  cookie?: string | null;
  acceptLanguage?: string | null;
}): Locale {
  return parseLocale(input.query) ?? parseLocale(input.cookie) ?? parseLocale(input.acceptLanguage?.split(",")[0]) ?? "en";
}

export { locales, brand };

const MONTHS: Record<Locale, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
};

export function formatTimestamp(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const months = MONTHS[locale];
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mon = months[date.getUTCMonth()];
  const y = date.getUTCFullYear();
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${dd} ${mon} ${y}, ${hh}:${mm} UTC`;
}

export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function isDecimalPoint(text: string, index: number): boolean {
  if (text[index] !== ".") return false;
  return /\d/.test(text[index - 1] ?? "") || /\d/.test(text[index + 1] ?? "");
}

/** Cut on a sentence end, or on a word boundary. A decimal point such as 2.2 is never a cut. */
export function truncateSentence(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  let end = -1;
  for (let i = slice.length - 1; i >= 40; i--) {
    const ch = slice[i];
    if (ch !== "." && ch !== "?" && ch !== "!") continue;
    if (isDecimalPoint(clean, i)) continue;
    const next = clean[i + 1] ?? "";
    if (next !== "" && next !== " ") continue;
    end = i;
    break;
  }
  if (end >= 40) return clean.slice(0, end + 1).trim();
  let wordEnd = slice.lastIndexOf(" ");
  const tokenStart = clean.lastIndexOf(" ", Math.max(0, max - 1)) + 1;
  let tokenStop = clean.indexOf(" ", tokenStart);
  if (tokenStop === -1) tokenStop = clean.length;
  const token = clean.slice(tokenStart, tokenStop);
  if (/\d+\.\d+/.test(token)) {
    wordEnd = tokenStop;
    const following = clean.indexOf(" ", tokenStop + 1);
    if (tokenStop < clean.length && clean[tokenStop] === " ") {
      wordEnd = following === -1 ? clean.length : following;
    }
  }
  const clipped = clean.slice(0, wordEnd > 0 ? wordEnd : max).trimEnd();
  return clipped.length < clean.length ? `${clipped}…` : clipped;
}

export function firstNumber(text: string): number | null {
  const match = text.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

export function magnitudeLine(original: string, corrected: string, plain: string): string | null {
  const from = firstNumber(original);
  const to = firstNumber(corrected);
  if (from === null || to === null || from <= 0 || to < 0 || to >= from) return null;
  const pct = Math.round((1 - to / from) * 1000) / 10;
  const direction = /direction survives|headline direction survives/i.test(`${plain} ${original} ${corrected}`)
    ? "Direction survives. "
    : "";
  return `${direction}Magnitude falls ${pct}%, from ${from} to ${to}.`;
}

export function oneLineFlaw(flawLabel: string, original: string, corrected: string): string {
  const arrow = original && corrected ? `${truncate(original, 42)} → ${truncate(corrected, 42)}` : truncate(original || corrected, 80);
  return truncate(`${flawLabel}: ${arrow}`, 110);
}

export function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    } else {
      current = next;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  const consumed = lines.join(" ").split(" ").length;
  if (consumed < words.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = truncate(last, Math.max(4, maxChars - 1));
    if (!lines[lines.length - 1].endsWith("…")) {
      lines[lines.length - 1] = truncate(`${lines[lines.length - 1]}…`, maxChars);
    }
  }
  return lines;
}
