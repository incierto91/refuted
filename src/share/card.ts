import { escapeXml, truncate, wrapLines } from "../lib/text";

export type CardVariant = "og" | "square" | "story";

export type CardModel = {
  variant: CardVariant;
  locale: "en" | "es";
  brand: string;
  tagline: string;
  kicker: string;
  title: string;
  claim: string;
  flaw: string;
  evidence: string;
  status: string;
  statusKey: string;
  handle: string;
  meta: string;
};

const SIZE: Record<CardVariant, { w: number; h: number }> = {
  og: { w: 1200, h: 630 },
  square: { w: 1080, h: 1080 },
  story: { w: 1080, h: 1920 },
};

const STATUS_COLOR: Record<string, string> = {
  verified: "#1c4634",
  disputed: "#f91880",
  fragile: "#6d28d9",
  rejected: "#6f2e2c",
  misstated: "#6f2e2c",
  non_original: "#6f2e2c",
  published: "#1c4634",
};

function tspans(lines: string[], x: number, y: number, lineHeight: number): string {
  return lines
    .map((line, i) => `<tspan x="${x}" y="${y + i * lineHeight}">${escapeXml(line)}</tspan>`)
    .join("");
}

export function cardSvg(model: CardModel): string {
  const { w, h } = SIZE[model.variant];
  const story = model.variant === "story";
  const square = model.variant === "square";
  const titleSize = story ? 72 : square ? 58 : 48;
  const titleChars = story ? 22 : square ? 24 : 32;
  const titleLines = wrapLines(model.title, titleChars, story ? 6 : 3);
  const claimSize = story ? 36 : 26;
  const claimChars = story ? 32 : square ? 32 : 52;
  const claimLines = wrapLines(model.claim, claimChars, story ? 5 : 3);
  const flawLineH = story ? 42 : 30;
  const flawLines = wrapLines(model.flaw, story ? 34 : square ? 36 : 70, 2);
  const ink = "#1b1714";
  const sheet = "#f6f3ec";
  const muted = "#4e463d";
  const oxblood = "#b86e00";
  const statusColor = STATUS_COLOR[model.statusKey] ?? ink;
  const pad = story ? 88 : 64;
  const titleY = story ? 280 : square ? 210 : 168;
  const claimY = titleY + titleLines.length * (titleSize + 8) + (story ? 48 : 28);
  const flawY = claimY + Math.max(1, claimLines.length) * (claimSize + 8) + (story ? 56 : 36);
  const footerH = story ? 180 : 92;
  const metaY = h - footerH - (story ? 80 : 36);
  const flawBottom = flawY + Math.max(0, flawLines.length - 1) * flawLineH;
  const showMeta = flawBottom + (story ? 40 : 24) < metaY;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${sheet}"/>
  <rect width="${w}" height="${story ? 28 : 16}" fill="${oxblood}"/>
  <text x="${pad}" y="${story ? 120 : 78}" fill="${oxblood}" font-family="Source Serif 4" font-size="${story ? 42 : 28}" font-weight="700">${escapeXml(model.brand)}</text>
  <text x="${pad}" y="${story ? 168 : 112}" fill="${muted}" font-family="Source Sans 3" font-size="${story ? 28 : 20}">${escapeXml(truncate(model.tagline, 64))}</text>
  <text x="${w - pad}" y="${story ? 120 : 78}" fill="${statusColor}" font-family="Source Sans 3" font-size="${story ? 32 : 22}" font-weight="600" text-anchor="end">${escapeXml(model.status)}</text>
  <text x="${w - pad}" y="${story ? 168 : 112}" fill="${ink}" font-family="Source Sans 3" font-size="${story ? 26 : 18}" font-weight="600" text-anchor="end">${escapeXml(model.evidence)}</text>
  <text fill="${ink}" font-family="Source Serif 4" font-size="${titleSize}" font-weight="700">${tspans(titleLines, pad, titleY, titleSize + 8)}</text>
  <text fill="${muted}" font-family="Source Serif 4" font-style="italic" font-size="${claimSize}">${tspans(claimLines.length ? claimLines : [" "], pad, claimY, claimSize + 8)}</text>
  <text fill="${ink}" font-family="Source Sans 3" font-size="${story ? 32 : 22}">${tspans(flawLines, pad, flawY, flawLineH)}</text>
  ${showMeta ? `<text x="${pad}" y="${metaY}" fill="${muted}" font-family="Source Sans 3" font-size="${story ? 26 : 18}">${escapeXml(truncate(model.meta, 80))}</text>` : ""}
  <rect y="${h - footerH}" width="${w}" height="${footerH}" fill="${ink}"/>
  <text x="${pad}" y="${h - footerH / 2 + (story ? 12 : 8)}" fill="${sheet}" font-family="Source Sans 3" font-size="${story ? 32 : 22}" font-weight="600">${escapeXml(model.handle ? `@${model.handle}` : model.brand)}</text>
  <text x="${w - pad}" y="${h - footerH / 2 + (story ? 12 : 8)}" fill="#e4d7c8" font-family="Source Sans 3" font-size="${story ? 26 : 18}" text-anchor="end">${escapeXml(truncate(model.kicker, 42))}</text>
</svg>`;
}

export function cardSize(variant: CardVariant): { width: number; height: number } {
  const box = SIZE[variant];
  return { width: box.w, height: box.h };
}
