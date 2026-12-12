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

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  verified: { bg: "#0d3326", fg: "#34d399" },
  published: { bg: "#0d3326", fg: "#34d399" },
  fragile: { bg: "#271b45", fg: "#c4b5fd" },
  disputed: { bg: "#3b1420", fg: "#fb7185" },
  rejected: { bg: "#292d36", fg: "#cbd5e1" },
  misstated: { bg: "#292d36", fg: "#cbd5e1" },
  non_original: { bg: "#292d36", fg: "#cbd5e1" },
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
  const pad = story ? 80 : 60;

  const bg = "#0b0d10";
  const surface = "#13161b";
  const border = "#252b36";
  const ink = "#f8fafc";
  const muted = "#94a3b8";
  const accent = "#ffb020";
  const st = STATUS_STYLE[model.statusKey] ?? { bg: "#2c2210", fg: accent };

  const titleSize = story ? 66 : square ? 54 : 44;
  const titleChars = story ? 24 : square ? 26 : 36;
  const titleLines = wrapLines(model.title, titleChars, story ? 5 : 3);

  const claimSize = story ? 34 : 24;
  const claimChars = story ? 34 : square ? 36 : 56;
  const claimLines = wrapLines(model.claim, claimChars, story ? 4 : 2);

  const flawSize = story ? 34 : 24;
  const flawLines = wrapLines(model.flaw, story ? 34 : square ? 36 : 58, 2);

  const titleY = story ? 310 : square ? 230 : 185;
  const claimY = titleY + titleLines.length * (titleSize + 10) + (story ? 44 : 24);
  const boxY = claimY + Math.max(1, claimLines.length) * (claimSize + 8) + (story ? 44 : 22);
  const boxH = flawLines.length * (flawSize + 10) + (story ? 56 : 36);
  const footerH = story ? 160 : 84;
  const metaY = h - footerH - (story ? 56 : 26);
  const showMeta = boxY + boxH + 18 < metaY;

  const badgeText = truncate(model.status.toUpperCase(), 26);
  const badgeW = Math.max(180, badgeText.length * (story ? 18 : 13) + 44);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${bg}"/>
  <rect width="${w}" height="${story ? 18 : 10}" fill="${accent}"/>
  <circle cx="${pad + 8}" cy="${story ? 98 : 66}" r="${story ? 10 : 7}" fill="${accent}"/>
  <text x="${pad + (story ? 32 : 24)}" y="${story ? 112 : 76}" fill="${ink}" font-family="Source Serif 4" font-size="${story ? 42 : 30}" font-weight="700">${escapeXml(model.brand)}</text>
  <text x="${pad}" y="${story ? 156 : 108}" fill="${muted}" font-family="Source Sans 3" font-size="${story ? 26 : 18}">${escapeXml(truncate(model.tagline, 62))}</text>
  <rect x="${w - pad - badgeW}" y="${story ? 64 : 44}" width="${badgeW}" height="${story ? 56 : 40}" rx="${story ? 28 : 20}" fill="${st.bg}"/>
  <text x="${w - pad - badgeW / 2}" y="${story ? 102 : 71}" fill="${st.fg}" font-family="Source Sans 3" font-size="${story ? 24 : 17}" font-weight="600" text-anchor="middle">${escapeXml(badgeText)}</text>
  <text fill="${ink}" font-family="Source Serif 4" font-size="${titleSize}" font-weight="700">${tspans(titleLines, pad, titleY, titleSize + 10)}</text>
  <text fill="${muted}" font-family="Source Sans 3" font-size="${claimSize}">${tspans(claimLines.length ? claimLines : [" "], pad, claimY, claimSize + 8)}</text>
  <rect x="${pad}" y="${boxY}" width="${w - pad * 2}" height="${boxH}" rx="14" fill="${surface}" stroke="${border}" stroke-width="2"/>
  <rect x="${pad}" y="${boxY}" width="6" height="${boxH}" rx="3" fill="${accent}"/>
  <text fill="${accent}" font-family="Source Sans 3" font-size="${flawSize}" font-weight="600">${tspans(flawLines, pad + 26, boxY + (story ? 48 : 34), flawSize + 10)}</text>
  ${showMeta ? `<text x="${pad}" y="${metaY}" fill="${muted}" font-family="Source Sans 3" font-size="${story ? 24 : 17}">${escapeXml(truncate(model.meta, 82))}</text>` : ""}
  <rect y="${h - footerH}" width="${w}" height="${footerH}" fill="${surface}"/>
  <line x1="0" y1="${h - footerH}" x2="${w}" y2="${h - footerH}" stroke="${border}" stroke-width="2"/>
  <text x="${pad}" y="${h - footerH / 2 + (story ? 10 : 7)}" fill="${ink}" font-family="Source Sans 3" font-size="${story ? 30 : 20}" font-weight="600">${escapeXml(model.handle ? `@${model.handle}` : "refuted.science")}</text>
  <text x="${w - pad}" y="${h - footerH / 2 + (story ? 10 : 7)}" fill="${accent}" font-family="Source Sans 3" font-size="${story ? 26 : 18}" font-weight="600" text-anchor="end">${escapeXml(truncate(model.kicker, 48))}</text>
</svg>`;
}

export function cardSize(variant: CardVariant): { width: number; height: number } {
  const box = SIZE[variant];
  return { width: box.w, height: box.h };
}
