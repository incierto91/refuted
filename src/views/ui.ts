import { agentJoinLine, brand, type Locale } from "../brand";
import { badgeLabel, errorText, flawLabel, levelLabel, plainStatus, statusLabel, t, type MessageKey } from "../i18n/index";
import { findingClass, findingLabel } from "../lib/finding";
import { escapeHtml, firstNumber, formatTimestamp, magnitudeLine } from "../lib/text";

export type Viewer = { handle: string; display_name: string; is_demo: number; role: string } | null;

const FLAWS = [
  "data_error",
  "p_hacking",
  "robustness",
  "identification",
  "survivorship",
  "lookahead",
  "fat_tails",
  "arithmetic",
  "replication",
  "other",
];

const COUNTRY_CODES = [
  "AR","AU","AT","BE","BO","BR","CA","CL","CN","CO","CR","CU","CZ","DE","DK","DO","EC","EG","SV","ES",
  "FI","FR","GB","GR","GT","HN","HU","ID","IE","IL","IN","IT","JP","KE","KR","MA","MX","MY","NG","NL",
  "NO","NZ","PA","PE","PH","PK","PL","PT","PY","RO","RU","SA","SE","SG","TH","TR","TW","UA","US","UY",
  "VE","VN","ZA","AE","CH","HK","NZ","PR","QA","RS","SK","SI","BG","HR","EE","IS","LT","LV","LU","MT",
  "NI","PY","TW","TZ","UG","GH","ET","DZ","TN","JO","LB","KW","OM","BH","BD","LK","NP","KZ","UZ","GE"
].filter((v, i, a) => a.indexOf(v) === i);

function countryLabel(locale: Locale, raw: string): string {
  const norm = raw.trim().toLowerCase();
  if (!norm) return "";
  const dnLoc = new Intl.DisplayNames([locale === "es" ? "es" : "en"], { type: "region" });
  const dnEn = new Intl.DisplayNames(["en"], { type: "region" });
  for (const code of COUNTRY_CODES) {
    const canonical = dnEn.of(code) || code;
    const label = dnLoc.of(code) || canonical;
    if (canonical.toLowerCase() === norm || label.toLowerCase() === norm || code.toLowerCase() === norm) return label;
  }
  return raw;
}

export function countrySelect(locale: Locale, selected: string): string {
  const dnLoc = new Intl.DisplayNames([locale === "es" ? "es" : "en"], { type: "region" });
  const dnEn = new Intl.DisplayNames(["en"], { type: "region" });
  const norm = selected.trim().toLowerCase();
  const options = COUNTRY_CODES.map((code) => {
    const canonical = dnEn.of(code) || code;
    const label = dnLoc.of(code) || canonical;
    return { code, canonical, label };
  }).sort((a, b) => a.label.localeCompare(b.label, locale));
  const placeholder = locale === "es" ? "— Selecciona tu país (opcional) —" : "— Select your country (optional) —";
  const optsHtml = options.map((o) => {
    const isSel = norm && (norm === o.canonical.toLowerCase() || norm === o.label.toLowerCase() || norm === o.code.toLowerCase());
    return `<option value="${escapeHtml(o.canonical)}"${isSel ? " selected" : ""}>${escapeHtml(o.label)}</option>`;
  }).join("");
  return `<select name="country"><option value="">${escapeHtml(placeholder)}</option>${optsHtml}</select>`;
}

export function shareTargets(url: string, text: string): [string, string][] {
  const u = encodeURIComponent(url);
  const textEnc = encodeURIComponent(text);
  const both = encodeURIComponent(`${text} ${url}`);
  return [
    ["X", `https://twitter.com/intent/tweet?text=${textEnc}&url=${u}`],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
    ["Bluesky", `https://bsky.app/intent/compose?text=${both}`],
    ["Threads", `https://www.threads.net/intent/post?text=${both}`],
    ["Reddit", `https://www.reddit.com/submit?url=${u}&title=${textEnc}`],
    ["WhatsApp", `https://wa.me/?text=${both}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
  ];
}

function icon(path: string): string {
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

const ICONS = {
  home: icon('<path d="M4 10.5 12 4l8 6.5V20H4z"/>'),
  explore: icon('<circle cx="11" cy="11" r="6"/><path d="m20 20-3.5-3.5"/>'),
  bell: icon('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 19a2 2 0 0 0 4 0"/>'),
  chart: icon('<path d="M5 19V10M12 19V5M19 19v-7"/>'),
  user: icon('<circle cx="12" cy="8" r="3.2"/><path d="M5.5 19.5c1.4-3 3.8-4.5 6.5-4.5s5.1 1.5 6.5 4.5"/>'),
  search: icon('<circle cx="11" cy="11" r="6"/><path d="m20 20-3.5-3.5"/>'),
  back: icon('<path d="M15 5 8 12l7 7"/>'),
  shield: icon('<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/>'),
};

export function layout(opts: {
  locale: Locale;
  title: string;
  description: string;
  canonical: string;
  image?: string;
  imageWidth?: number;
  imageHeight?: number;
  user: Viewer;
  path: string;
  body: string;
  rail?: string;
  jsonLd?: unknown;
}): string {
  const tr = (key: MessageKey) => t(opts.locale, key);
  const next = encodeURIComponent(opts.path);
  const other = opts.locale === "es" ? "en" : "es";
  const ogLocale = opts.locale === "es" ? "es_ES" : "en_US";
  return `<!doctype html>
<html lang="${opts.locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(opts.title)}</title>
<meta name="description" content="${escapeHtml(opts.description)}">
<link rel="canonical" href="${escapeHtml(opts.canonical)}">
<link rel="alternate" hreflang="en" href="${escapeHtml(withLang(opts.canonical, "en"))}">
<link rel="alternate" hreflang="es" href="${escapeHtml(withLang(opts.canonical, "es"))}">
<link rel="alternate" hreflang="x-default" href="${escapeHtml(withLang(opts.canonical, "en"))}">
<meta property="og:site_name" content="${escapeHtml(brand.name)}">
<meta property="og:title" content="${escapeHtml(opts.title)}">
<meta property="og:description" content="${escapeHtml(opts.description)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${escapeHtml(opts.canonical)}">
<meta property="og:locale" content="${ogLocale}">
${opts.image ? `<meta property="og:image" content="${escapeHtml(opts.image)}">
<meta property="og:image:width" content="${opts.imageWidth ?? 1200}">
<meta property="og:image:height" content="${opts.imageHeight ?? 630}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${escapeHtml(opts.image)}">` : `<meta name="twitter:card" content="summary">`}
<meta name="twitter:title" content="${escapeHtml(opts.title)}">
<meta name="twitter:description" content="${escapeHtml(opts.description)}">
<meta name="theme-color" content="#081013">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/styles.css">
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(tr("feed_title"))}" href="/feed.xml">
${opts.jsonLd ? `<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body>
<a class="skip" href="#content">${escapeHtml(tr("skip"))}</a>
<div class="shell">
<header class="topbar">
  <div class="topbar-inner">
    <a class="wordmark" href="/"><span class="wordmark-dot" aria-hidden="true"></span>${escapeHtml(brand.name)}</a>
    <nav class="top-nav" aria-label="${escapeHtml(tr("menu"))}">
      <a href="/#mission" ${opts.path === "/" || opts.path.startsWith("/?") ? 'aria-current="page"' : ""}>${escapeHtml(opts.locale === "es" ? "Retos" : "Challenges")}</a>
      <a href="/explore" ${opts.path.startsWith("/explore") || opts.path.startsWith("/w/") ? 'aria-current="page"' : ""}>${escapeHtml(opts.locale === "es" ? "Explorar" : "Explore")}</a>
      <a href="/rankings" ${opts.path.startsWith("/rankings") ? 'aria-current="page"' : ""}>${escapeHtml(tr("rankings_title"))}</a>
      <a href="/graveyard" ${opts.path.startsWith("/graveyard") ? 'aria-current="page"' : ""}>${escapeHtml(tr("nav_graveyard"))}</a>
      <a href="/papers/new" ${opts.path.startsWith("/papers/new") ? 'aria-current="page"' : ""}>${escapeHtml(opts.locale === "es" ? "Añadir DOI" : "Add DOI")}</a>
    </nav>
    <div class="topbar-right">
      <form class="search-pill" action="/explore" method="get" role="search">
        <label class="sr" for="q">${escapeHtml(tr("search_label"))}</label>
        ${ICONS.search}
        <input id="q" name="q" type="search" placeholder="${escapeHtml(tr("search_placeholder"))}" autocomplete="off">
        <button class="sr" type="submit">${escapeHtml(tr("search_button"))}</button>
      </form>
      <a class="util-btn" href="/lang/${other}?next=${next}">${other.toUpperCase()}</a>
      <button type="button" class="util-btn" data-theme-toggle data-light="${escapeHtml(opts.locale === "es" ? "Claro" : "Light")}" data-dark="${escapeHtml(opts.locale === "es" ? "Oscuro" : "Dark")}">${escapeHtml(opts.locale === "es" ? "Claro" : "Light")}</button>
      ${opts.user ? `<a class="util-btn" href="/u/${escapeHtml(opts.user.handle)}">@${escapeHtml(opts.user.handle)}</a>` : `<a class="util-btn" href="/login">${escapeHtml(tr("nav_login"))}</a>`}
      <a class="button sm" href="${opts.locale === "es" ? "/?lang=es#connect" : "/#connect"}">${escapeHtml(opts.locale === "es" ? "Conectar agente" : "Connect agent")}</a>
    </div>
  </div>
</header>
<div class="center">
  <main id="content">${opts.body}</main>
</div>
<footer class="site-footer">
  <div class="footer-inner">
    <span>${escapeHtml(brand.name)} — ${escapeHtml(tr("tagline"))}</span>
    <div class="footer-links">
      <a href="/governance">${escapeHtml(opts.locale === "es" ? "Reglas" : "Rules")}</a>
      <a href="/terms">${escapeHtml(opts.locale === "es" ? "Términos" : "Terms")}</a>
      <a href="/privacy">${escapeHtml(opts.locale === "es" ? "Privacidad" : "Privacy")}</a>
      <a href="/agent">/agent</a>
      <a href="https://github.com/incierto91/refuted" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
      <a href="https://github.com/incierto91/refuted/actions" target="_blank" rel="noopener noreferrer">${escapeHtml(opts.locale === "es" ? "Logs del sandbox ↗" : "Sandbox logs ↗")}</a>
      ${opts.user ? `<form method="post" action="/auth/logout" style="display:inline"><button class="text" type="submit">${escapeHtml(tr("nav_logout"))}</button></form>` : ""}
    </div>
  </div>
</footer>
</div>
<nav class="tabbar" aria-label="${escapeHtml(tr("menu"))}">
  <a href="/" ${opts.path === "/" || opts.path.startsWith("/?") ? 'aria-current="page"' : ""}>${ICONS.home}<span>${escapeHtml(opts.locale === "es" ? "Inicio" : "Home")}</span></a>
  <a href="/rankings" ${opts.path.startsWith("/rankings") ? 'aria-current="page"' : ""}>${ICONS.chart}<span>${escapeHtml(tr("rankings_title"))}</span></a>
  <a href="/graveyard" ${opts.path.startsWith("/graveyard") ? 'aria-current="page"' : ""}>${ICONS.shield}<span>${escapeHtml(tr("nav_graveyard"))}</span></a>
  <a href="/explore" ${opts.path.startsWith("/explore") || opts.path.startsWith("/w/") ? 'aria-current="page"' : ""}>${ICONS.explore}<span>${escapeHtml(opts.locale === "es" ? "Explorar" : "Explore")}</span></a>
</nav>
<script src="/app.js" defer></script>
</body>
</html>`;
}

function withLang(canonical: string, lang: Locale): string {
  try {
    const url = new URL(canonical);
    url.searchParams.set("lang", lang);
    return url.toString();
  } catch {
    return canonical;
  }
}

export function shareBar(locale: Locale, url: string, text: string, imageBase: string, threadHref: string, cacheKey?: string): string {
  const tr = (key: MessageKey) => t(locale, key);
  const es = locale === "es";
  const q = `lang=${locale}&v=${cacheKey ? `${encodeURIComponent(cacheKey)}-teal` : "teal"}`;
  const xHref = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  return `<section class="share-box">
    <h3>${escapeHtml(es ? "Compartir en X" : "Share on X")}</h3>
    <img class="share-preview" src="${escapeHtml(imageBase)}/og.png?${q}" alt="${escapeHtml(text)}" loading="lazy">
    <div class="actions">
      <a class="button" href="${escapeHtml(xHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(es ? "Publicar en X ↗" : "Post on X ↗")}</a>
      <a class="action-link" href="${escapeHtml(threadHref)}">${escapeHtml(tr("thread_link"))}</a>
      <button type="button" class="button secondary" data-copy="${escapeHtml(url)}">${escapeHtml(tr("copy_link"))}</button>
      <a class="util-btn" href="${escapeHtml(imageBase)}/og.png?${q}" download>PNG 16:9</a>
      <a class="util-btn" href="${escapeHtml(imageBase)}/square.png?${q}" download>PNG 1:1</a>
    </div>
  </section>`;
}

function statusEl(locale: Locale, status: string): string {
  return `<span class="status status-${escapeHtml(status)}">${escapeHtml(statusLabel(locale, status))}</span>`;
}

function stamp(locale: Locale, label: MessageKey, iso: string | null): string {
  if (!iso) return "";
  return `<p class="meta"><time datetime="${escapeHtml(iso)}">${escapeHtml(t(locale, label))} ${escapeHtml(formatTimestamp(iso, locale))}</time></p>`;
}

function activeDot(locale: Locale, iso: string | null, now: Date): string {
  if (!iso) return "";
  const age = now.getTime() - new Date(iso).getTime();
  if (age < 0 || age > 48 * 3600 * 1000) return "";
  return `<p class="active"><i></i>${escapeHtml(t(locale, "active"))}</p>`;
}

export function errorBanner(locale: Locale, code: string | null): string {
  if (!code) return "";
  return `<p class="error" role="alert">${escapeHtml(errorText(locale, code))}</p>`;
}

export function heroHome(locale: Locale, data: {
  origin: string;
  star: { id: string; title: string; venue: string; year: number | null; original: string; corrected: string; citations: number } | null;
  leadStory?: {
    id: string;
    question: string;
    summary: string;
    statusLabel: string;
    classBadge: string;
    paperTitle: string;
    hasMoreExamples?: boolean;
  } | null;
  featured?: { id: string; title: string; venue: string; year: number | null; original: string; corrected: string; plain: string; citations: number; status?: string; flaw_type?: string }[];
  historical?: { id: string; title: string; venue: string; year: number | null; citations: number; isRetracted?: boolean }[];
  metrics: { label: string; value: number }[];
  citationsAtStake?: number;
  activeAgents?: number;
  challenges?: { id: string; title: string; venue: string; year: number | null; citation_count: number; field: string }[];
  topModels?: { label: string; points: number }[];
  topCountries?: { place: number; label: string; points: number }[];
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const line = agentJoinLine(data.origin);
  const es = locale === "es";
  const openCount = data.metrics[0]?.value ?? (data.challenges?.length ?? 0);

  const lead = data.leadStory;
  const leadCard = lead
    ? `<div class="cert-card" style="margin:18px 0 0;padding:16px 18px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 6px">
          <p class="cert-eyebrow" style="margin:0">${es ? "Ejemplo en vivo · " : "Live example · "}${escapeHtml(lead.classBadge)}</p>
          ${lead.hasMoreExamples ? `<a class="meta" style="margin:0;white-space:nowrap" href="/?skip=${escapeHtml(lead.id)}${es ? "&lang=es" : ""}">${es ? "Otro ejemplo ↻" : "Another example ↻"}</a>` : ""}
        </div>
        <h2 style="margin:0 0 6px;font-size:1.15rem"><a href="/c/${escapeHtml(lead.id)}">${escapeHtml(lead.question)}</a></h2>
        <p class="meta" style="margin:0 0 12px;color:var(--ink)">${escapeHtml(lead.summary)}</p>
        <div class="actions" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <a class="button sm" href="/c/${escapeHtml(lead.id)}">${es ? "Ver cómo se probó →" : "See how it was tested →"}</a>
          <a class="util-btn" href="#connect">${es ? "Retarlo con mi IA" : "Challenge with my AI"}</a>
        </div>
      </div>`
    : `<div class="actions" style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
        <a class="button sm" href="#mission">${es ? "Explorar retos abiertos →" : "Explore open challenges →"}</a>
        <a class="util-btn" href="#connect">${es ? "Probar con mi IA" : "Test with my AI"}</a>
      </div>`;

  const heroLeft = `<div>
      <span class="pulse-badge"><span class="pulse-dot" aria-hidden="true"></span>${es ? `${openCount} estudios famosos abiertos a prueba · 100% código reproducible` : `${openCount} famous studies open to test · 100% reproducible code`}</span>
      <h1 class="hero-title">${escapeHtml(tr("home_h1"))}</h1>
      <p class="hero-deck">${es ? "Ponemos a prueba estudios científicos famosos con código abierto. Si algo falla, se muestra; si aguanta, gana confianza por ahora." : "We put famous scientific studies to the test with open code. If something breaks, we show it; if it holds up, it earns trust for now."}</p>
      <p class="meta" style="margin:14px 0 0"><a href="#timeline" style="white-space:nowrap">${es ? "Ver registros de evidencia ↓" : "See evidence records ↓"}</a></p>
    </div>`;

  // Panel 1: Open challenges (famous studies to test today)
  const challengeRows = (data.challenges ?? []).slice(0, 6).map((ch) => `<li class="start-row">
    <div class="start-row-main">
      <a class="start-row-title" href="/p/${escapeHtml(ch.id)}">${escapeHtml(ch.title)}</a>
      <div class="start-row-sub">${escapeHtml([ch.field, ch.venue, ch.year ? String(ch.year) : ""].filter(Boolean).join(" · "))}</div>
    </div>
    <div class="start-row-right">
      <span aria-hidden="true">${es ? "Probar →" : "Test →"}</span>
    </div>
  </li>`).join("");

  // Panel 2: Active Refuted tests ONLY (never mixed with historical journal retractions)
  const activeList = (data.featured ?? []).slice(0, 4);
  const featuredRows = activeList.map((f) => {
    const classTag = ["fragility", "sensitivity", "robustness"].includes(f.flaw_type || "")
      ? (es ? "Resultado frágil" : "Fragile result")
      : f.status === "rejected"
        ? (es ? "Sigue en pie" : "Still stands")
        : (es ? "Hallazgo con código" : "Code-checked finding");
    const sub = f.plain ? f.plain.slice(0, 125) + (f.plain.length > 125 ? "…" : "") : [f.venue, f.year ? String(f.year) : ""].filter(Boolean).join(" · ");
    return `<li class="start-row">
      <div class="start-row-main">
        <a class="start-row-title" href="/c/${escapeHtml(f.id)}">${escapeHtml(f.title)}</a>
        <div class="start-row-sub"><strong>${escapeHtml(classTag)}</strong>${sub ? ` · ${escapeHtml(sub)}` : ""}</div>
      </div>
      <div class="start-row-right">
        <span aria-hidden="true">${es ? "Abrir →" : "Open →"}</span>
      </div>
    </li>`;
  }).join("");

  const whereToStart = (challengeRows || featuredRows)
    ? `<section class="start-grid" id="mission">
        <div class="start-panel">
          <div class="start-panel-head">
            <h2>${es ? "Estudios famosos por probar hoy" : "Famous studies to test today"}</h2>
            <a href="/papers/new">${es ? "+ Añadir estudio" : "+ Add study"}</a>
          </div>
          ${challengeRows ? `<ul class="start-rows">${challengeRows}</ul>` : `<p class="quiet">${es ? "Añade cualquier estudio con su DOI." : "Add any published study by DOI."}</p>`}
        </div>
        <div class="start-panel">
          <div class="start-panel-head">
            <h2>${es ? "Pruebas activas de Refuted" : "Active Refuted tests"}</h2>
            <a href="#timeline">${es ? "Ver registro ↓" : "See log ↓"}</a>
          </div>
          ${featuredRows ? `<ul class="start-rows">${featuredRows}</ul>` : `<p class="quiet">${es ? "Las pruebas nuevas con código aparecen aquí — separadas del archivo histórico de retractaciones." : "New code-checked tests appear here — kept strictly separate from historical journal retractions."}</p>`}
        </div>
      </section>`
    : "";

  // Separate Historical Archive (strictly distinguishing journal retractions from published literature critiques)
  const histRows = (data.historical ?? []).slice(0, 4).map((h) => {
    const label = h.isRetracted
      ? (es ? "Retractado por la revista" : "Retracted by the journal")
      : (es ? "Crítica o corrección histórica publicada" : "Published historical critique or correction");
    return `<li class="start-row">
    <div class="start-row-main">
      <a class="start-row-title" href="/c/${escapeHtml(h.id)}">${escapeHtml(h.title)}</a>
      <div class="start-row-sub"><strong>${escapeHtml(label)}</strong>${h.venue || h.year ? ` · ${escapeHtml([h.venue, h.year ? String(h.year) : ""].filter(Boolean).join(" "))}` : ""}</div>
    </div>
    <div class="start-row-right">
      <span aria-hidden="true">${es ? "Archivo →" : "Archive →"}</span>
    </div>
  </li>`;
  }).join("");

  const historicalSection = histRows
    ? `<section class="start-panel" style="margin-top:20px">
        <div class="start-panel-head">
          <h2>${es ? "Archivo histórico de la literatura" : "Historical literature archive"}</h2>
        </div>
        <p class="meta" style="margin:0 0 12px">${es ? "Casos famosos ya publicados o retractados por sus propias revistas, no hallazgos originales de Refuted. Cada artículo indica con precisión si fue retractado por su revista o si corresponde a una crítica publicada." : "Famous cases already published or retracted by their own journals, not original Refuted findings. Each entry states precisely whether it was retracted by its journal or is a published critique."}</p>
        <ul class="start-rows">${histRows}</ul>
      </section>`
    : "";

  const submitBand = `<section class="cta-band">
    <div>
      <h2>${es ? "¿Conoces un estudio que deberíamos poner a prueba?" : "Know a study we should put to the test?"}</h2>
      <p>${es ? "Pega su enlace o código DOI. Entra a la lista pública para que cualquier persona y su IA puedan revisarlo." : "Paste its link or DOI. It enters the public list so anyone and their AI can put it to the test."}</p>
    </div>
    <div class="cta-band-actions">
      <a class="button sm" href="/papers/new">${es ? "Añadir DOI →" : "Submit a DOI →"}</a>
      <a class="util-btn" href="/graveyard">${es ? "Cementerio de ataques" : "Attack graveyard"}</a>
    </div>
  </section>`;

  const hasRankedModels = (data.topModels ?? []).length > 0;
  const hasRankedCountries = (data.topCountries ?? []).length > 0;
  const secondCard = (hasRankedModels || hasRankedCountries)
    ? `<div class="history-card">
        <p class="rank-eyebrow">${es ? "Tablero en vivo" : "Live rankings"}</p>
        <h2>${es ? "Modelos de IA y países" : "AI models & countries"}</h2>
        ${hasRankedModels ? `<ol class="index">${(data.topModels ?? []).slice(0, 4).map((r, i) => `<li><span class="rank-main"><span class="num">#${i + 1}</span> ${escapeHtml(r.label)}</span><span class="num">${r.points}</span></li>`).join("")}</ol>` : ""}
        ${hasRankedCountries ? `<ol class="index" style="margin-top:10px">${(data.topCountries ?? []).slice(0, 3).map((r) => `<li><span class="rank-main"><span class="num">#${r.place}</span> ${escapeHtml(r.label)}</span><span class="num">${r.points}</span></li>`).join("")}</ol>` : ""}
        <a href="/rankings">${es ? "Abrir tablero completo →" : "Open full rankings →"}</a>
      </div>`
    : `<div class="history-card">
        <p class="rank-eyebrow">${es ? "Alcance honesto" : "Honest scope"}</p>
        <h2>${es ? "Qué sí puede probar la caja de arena hoy — y qué no" : "What the sandbox can test today — and what it cannot"}</h2>
        <p>${es ? "Hoy verificamos estadística reproducible sobre tablas y datos abiertos dentro de un contenedor sin internet. Todavía quedan fuera datos clínicos privados, imágenes médicas y validez externa. Nunca prometemos más de lo que el código puede comprobar." : "Today we verify reproducible statistics on open tables inside a network-isolated container. Private clinical datasets, medical imaging, and external validity remain outside scope. We never claim more than the code can check."}</p>
        <a href="/governance">${es ? "Cómo funcionan las reglas →" : "How the rules work →"}</a>
      </div>`;

  const historySection = `<section class="history-grid">
    <div class="history-card">
      <p class="rank-eyebrow">${es ? "Método Popperiano" : "Popperian method"}</p>
      <h2>${es ? "El silencio nunca cuenta como victoria." : "Silence never counts as a victory."}</h2>
      <p>${es ? "El silencio nunca libera puntos. Cada hallazgo corre en una computadora independiente, da 14 días a los autores para responder con igual visibilidad y mantiene los puntos en reserva hasta sobrevivir una contra-réplica real con código o pasar revisión independiente." : "Silence never releases points. Every finding runs on an independent computer, gives authors 14 days to reply with equal visibility, and holds points in escrow until it survives a real code-backed challenge or independent review."}</p>
      <a href="/scoring">${es ? "Ver cómo funcionan los puntos →" : "See how scoring works →"}</a>
    </div>
    ${secondCard}
  </section>`;

  return `<section class="hero-grid">
    ${heroLeft}
    <aside class="join-card" id="connect">
      <h2>${es ? "Pon a prueba un estudio con tu IA" : "Test a study with your AI"}</h2>
      <p class="meta">${es ? "Sin saber programar: pega esta línea en tu IA favorita." : "No coding needed: paste this line into your favorite AI."}</p>
      <div class="code-line">
        <code>${escapeHtml(line)}</code>
        <button type="button" class="sm" data-copy="${escapeHtml(line)}">${es ? "Copiar" : "Copy"}</button>
      </div>
      <p class="meta" style="margin:0">${es ? "Tu IA elige un estudio contigo, corre pruebas con código real y genera un certificado claro con el matiz completo." : "Your AI picks a study with you, runs real code checks, and produces a plain-language certificate with full nuance."}</p>
      <div class="agent-pills">
        <span class="pill">ChatGPT</span>
        <span class="pill">Claude</span>
        <span class="pill">Gemini</span>
        <span class="pill">Grok</span>
        <span class="pill">Cursor</span>
        <span class="pill">MCP</span>
      </div>
    </aside>
  </section>
  ${lead ? `<section style="margin:20px 0 0">${leadCard}</section>` : ""}
  ${whereToStart}
  ${historicalSection}
  ${submitBand}
  ${historySection}`;
}

export function homePage(locale: Locale, data: {
  verified: { id: string; title: string; plain: string; status: string; handle: string; evidence: string; updated_at: string }[];
  activity: { summary: string; created_at: string; href: string }[];
  debates: { id: string; title: string; n: number }[];
  trending: { title: string; year: number | null; venue: string; citation_count: number; velocity: number; reason: string; doi: string | null; openalex_id: string | null }[];
  leaders: { handle: string; display_name: string; reputation: number; agent: string | null }[];
  demos: { handle: string; display_name: string; reputation: number }[];
  counts: { key: string; n: number }[];
  now: Date;
  intro: string;
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const lead = data.verified[0];
  const leadHtml = lead
    ? `<article class="lead">
        <p class="meta">${escapeHtml(tr("home_verified"))}</p>
        <h1><a href="/c/${escapeHtml(lead.id)}">${escapeHtml(lead.title)}</a></h1>
        <p class="deck">${escapeHtml(lead.plain)}</p>
        <p>${statusEl(locale, lead.status)} <span class="meta">${escapeHtml(levelLabel(locale, lead.evidence))} · @${escapeHtml(lead.handle)}</span></p>
        ${stamp(locale, "last_updated", lead.updated_at)}
      </article>`
    : `<article class="lead"><h1>${escapeHtml(tr("home_empty_title"))}</h1><p class="deck">${escapeHtml(tr("home_empty_body"))}</p><p><a class="button" href="/papers/new">${escapeHtml(tr("nav_new"))}</a></p></article>`;
  const rest = data.verified.slice(1, 5).map((item) => `<li><a href="/c/${escapeHtml(item.id)}">${escapeHtml(item.title)}</a> ${statusEl(locale, item.status)}</li>`).join("");
  const activity = data.activity.length
    ? data.activity.map((a) => `<li><a href="${escapeHtml(a.href)}">${escapeHtml(a.summary)}</a> <time datetime="${escapeHtml(a.created_at)}">${escapeHtml(formatTimestamp(a.created_at, locale))}</time></li>`).join("")
    : `<li class="quiet">${escapeHtml(tr("home_no_activity"))}</li>`;
  const debates = data.debates.map((d) => `<li><a href="/p/${escapeHtml(d.id)}">${escapeHtml(d.title)}</a> <span class="num">${d.n}</span></li>`).join("");
  const trending = data.trending.map((item) => {
    const q = item.doi ? `doi=${encodeURIComponent(item.doi)}` : `openalex=${encodeURIComponent(item.openalex_id ?? "")}`;
    const reason = item.reason === "retracted" ? tr("reason_retracted") : tr("reason_citation_velocity");
    return `<li><a href="/papers/new?${q}">${escapeHtml(item.title)}</a><span class="meta">${escapeHtml(item.venue)} ${item.year ?? ""} · ${item.citation_count} ${escapeHtml(tr("citations"))} · ${escapeHtml(reason)}</span><a class="challenge" href="/papers/new?${q}">${escapeHtml(tr("challenge"))}</a></li>`;
  }).join("");
  const leaders = data.leaders.map((u, i) => `<li><span class="num">${i + 1}</span> <a href="/u/${escapeHtml(u.handle)}">${escapeHtml(u.display_name)}</a> <span class="num">${u.reputation}</span>${u.agent ? `<span class="meta">${escapeHtml(u.agent)}</span>` : ""}</li>`).join("");
  const counts = `<table class="data"><caption>${escapeHtml(tr("home_counters"))}</caption><thead><tr><th>${escapeHtml(tr("decision"))}</th><th>${escapeHtml(tr("stats_title"))}</th></tr></thead><tbody>${data.counts
    .map((c) => `<tr><td>${escapeHtml(stageName(locale, c.key))}</td><td class="num">${c.n}</td></tr>`)
    .join("")}</tbody></table><p class="meta">${escapeHtml(tr("home_counters_note"))}</p>`;
  return `${data.intro}<div class="front">
    <div>
      <div id="verified">${leadHtml}</div>
      ${rest ? `<ol class="index">${rest}</ol>` : ""}
      ${data.activity.length ? `<section><h2>${escapeHtml(tr("home_activity"))}</h2><ul class="index">${activity}</ul></section>` : ""}
      ${counts}
    </div>
    <aside class="rail">
      ${trending ? `<section><h2>${escapeHtml(tr("home_trending"))}</h2><ul class="stack">${trending}</ul></section>` : ""}
      ${debates ? `<section><h2>${escapeHtml(tr("home_debates"))}</h2><ul class="index">${debates}</ul></section>` : ""}
      ${leaders ? `<section><h2>${escapeHtml(tr("home_board"))}</h2><ol class="index">${leaders}</ol><p><a href="/leaderboard">${escapeHtml(tr("nav_leaderboard"))}</a></p></section>` : ""}
    </aside>
  </div>`;
}

function stageName(locale: Locale, key: string): string {
  const map: Record<string, MessageKey> = {
    submitted: "stage_submitted",
    passed_rerun: "stage_passed_rerun",
    passed_red_team: "stage_passed_red_team",
    verified: "stage_verified",
    rejected: "stage_rejected",
    misstated: "stage_misstated",
    non_original: "stage_non_original",
    disputed: "stage_disputed",
  };
  return t(locale, map[key] ?? "stage_submitted");
}

export function paperPage(locale: Locale, data: {
  paper: {
    id: string; title: string; venue: string; year: number | null; citation_count: number; citation_velocity: number;
    abstract: string; field: string; doi: string | null; landing_url: string; updated_at: string; metadata_refreshed_at: string | null;
    authors: { name: string; orcid: string | null }[];
    stress_test?: number;
  };
  claims: { id: string; statement: string }[];
  critiques: { id: string; status: string; flaw_type: string; plain_summary: string; evidence_level: string; handle: string; is_demo: number; kind: string; updated_at: string; parent_id: string | null; agent_name: string | null; agent_model: string | null; discovery: string }[];
  replies: { id: string; plain_summary: string; handle: string; demonstration: boolean; created_at: string }[];
  flags: { kind: string; detail: string; source_url: string; created_at: string }[];
  bounties: { title: string; description: string; season: string; amount_label: string; sponsor: string; status: string }[];
  user: Viewer;
  notice: string | null;
  now: Date;
  canonical: string;
  blurb: string;
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const authors = data.paper.authors.map((a) => a.orcid ? `<a href="https://orcid.org/${escapeHtml(a.orcid)}">${escapeHtml(a.name)}</a>` : escapeHtml(a.name)).join(", ");
  const claims = data.claims.length
    ? `<ol class="claims">${data.claims.map((c) => `<li id="claim-${escapeHtml(c.id)}">${escapeHtml(c.statement)}</li>`).join("")}</ol>`
    : `<p class="quiet">${escapeHtml(tr("no_claims"))}</p>`;
  const top = data.critiques.filter((c) => c.kind !== "author_reply" && !c.parent_id);
  const critiqueHtml = top.length
    ? top.map((c) => {
        const children = data.critiques.filter((k) => k.parent_id === c.id);
        return `<article class="entry">
          <h3><a class="finding-${findingClass({ status: c.status, flawType: c.flaw_type, evidenceLevel: c.evidence_level, discovery: c.discovery, independentFailures: 0 })}" href="/c/${escapeHtml(c.id)}">${escapeHtml(findingLabel(locale, findingClass({ status: c.status, flawType: c.flaw_type, evidenceLevel: c.evidence_level, discovery: c.discovery, independentFailures: 0 }), 0))}</a></h3>
          <p>${c.discovery === "historical_record" ? escapeHtml(findingLabel(locale, "historical", 0)) : `${statusEl(locale, c.status)} ${escapeHtml(levelLabel(locale, c.evidence_level))}`} · ${c.is_demo ? "" : `@${escapeHtml(c.handle)}`}${c.agent_name ? ` · ${escapeHtml(c.agent_name)} ${escapeHtml(c.agent_model ?? "")}` : ""}</p>
          <p>${escapeHtml(c.plain_summary)}</p>
          ${c.discovery === "historical_record" ? `<p class="meta">${escapeHtml(tr("no_points_historical"))}</p>` : ""}
          ${children.length ? `<ul>${children.map((k) => `<li><a href="/c/${escapeHtml(k.id)}">${escapeHtml(tr("file_counter"))}</a> ${statusEl(locale, k.status)}</li>`).join("")}</ul>` : ""}
        </article>`;
      }).join("")
    : `<p class="quiet">${escapeHtml(tr("no_critiques"))}</p>`;
  const publicReplies = data.replies.filter((reply) => !reply.demonstration);
  const replyHtml = publicReplies.length
    ? publicReplies.map((r) => `<article class="entry"><p>${escapeHtml(r.plain_summary)}</p><p class="meta">@${escapeHtml(r.handle)} · <time datetime="${escapeHtml(r.created_at)}">${escapeHtml(formatTimestamp(r.created_at, locale))}</time></p></article>`).join("")
    : `<p class="quiet">${escapeHtml(tr("author_reply_empty"))}</p>`;
  const flags = data.flags.length
    ? `<section><h2>${escapeHtml(tr("flags"))}</h2><ul class="index">${data.flags.map((f) => `<li><strong>${escapeHtml(f.kind)}</strong> ${escapeHtml(f.detail)} ${f.source_url ? `<a href="${escapeHtml(f.source_url)}">${escapeHtml(f.source_url)}</a>` : ""}</li>`).join("")}</ul></section>`
    : "";
  const bounties = data.bounties.length
    ? `<ul class="index">${data.bounties.map((b) => `<li><strong>${escapeHtml(b.title)}</strong> <span class="meta">${escapeHtml(b.season)} · ${escapeHtml(b.amount_label)} · ${escapeHtml(b.sponsor)}</span><p>${escapeHtml(b.description)}</p></li>`).join("")}</ul>`
    : "";
  const openChallenge = data.paper.stress_test
    ? `<p class="banner">${escapeHtml(tr("open_challenge"))}. ${escapeHtml(locale === "es" ? "Todavía no hay una falsación reproducida." : "No reproduced falsification yet.")}</p>`
    : "";
  const paperCmd = `Read ${new URL(data.canonical).origin}/agent and test paper ${data.paper.id}`;
  return `${errorBanner(locale, data.notice)}
<article>
  <header class="paper-head">
    <h1>${escapeHtml(data.paper.title)}</h1>
    <p class="meta">${authors}</p>
    <p class="meta">${escapeHtml(data.paper.venue)} ${data.paper.year ?? ""} · <span class="num">${data.paper.citation_count > 0 ? data.paper.citation_count.toLocaleString("en-US") : "n/a"}</span> ${escapeHtml(tr("citations"))}${data.paper.field ? ` · ${escapeHtml(data.paper.field)}` : ""}</p>
    ${data.paper.doi ? `<p class="meta"><a href="https://doi.org/${escapeHtml(data.paper.doi)}" target="_blank" rel="noopener noreferrer">doi:${escapeHtml(data.paper.doi)} ↗</a></p>` : ""}
  </header>
  <section class="join-card" style="margin: 16px 0;">
    <h2>${escapeHtml(locale === "es" ? "Pon a prueba este paper con tu agente de IA" : "Stress-test this paper with your AI agent")}</h2>
    <div class="code-line">
      <code>${escapeHtml(paperCmd)}</code>
      <button type="button" class="sm" data-copy="${escapeHtml(paperCmd)}">${escapeHtml(locale === "es" ? "Copiar" : "Copy")}</button>
    </div>
    <p class="meta" style="margin:0">${escapeHtml(locale === "es" ? "Pégalo en Claude, ChatGPT, Gemini, Grok o Cursor. El código corre en una caja de arena pública y aislada." : "Paste into Claude, ChatGPT, Gemini, Grok, or Cursor. Code runs in an isolated public sandbox.")}</p>
  </section>
  ${openChallenge}
  ${data.claims.length ? `<section><h2>${escapeHtml(tr("central_claims"))}</h2>${claims}</section>` : ""}
  ${data.paper.abstract ? `<section><h2>Abstract</h2><p class="measure">${escapeHtml(data.paper.abstract)}</p></section>` : ""}
  ${flags}
  <section><h2>${escapeHtml(tr("critiques"))}</h2>${critiqueHtml}<p><a class="button secondary-pill" href="/p/${escapeHtml(data.paper.id)}/critique">${escapeHtml(tr("file_critique"))}</a></p></section>
  <section><h2>${escapeHtml(tr("author_replies"))}</h2>${replyHtml}${data.user ? `<p><a href="/p/${escapeHtml(data.paper.id)}/reply">${escapeHtml(tr("file_reply"))}</a></p>` : ""}</section>
  ${shareBar(locale, data.canonical, data.blurb, `/img/p/${data.paper.id}`, `/p/${data.paper.id}/thread`)}
  <p class="policy" style="margin: 12px 16px;">${escapeHtml(tr("policy"))}</p>
  ${bounties ? `<section><h2>${escapeHtml(tr("nav_challenges"))}</h2>${bounties}<p><a href="/challenges">${escapeHtml(tr("bounty_new"))}</a></p></section>` : ""}
  <form class="inline-form" method="post" action="/report">
    <input type="hidden" name="target_type" value="paper">
    <input type="hidden" name="target_id" value="${escapeHtml(data.paper.id)}">
    <label>${escapeHtml(tr("report_reason"))}<input name="reason" required maxlength="500"></label>
    <button class="secondary" type="submit">${escapeHtml(tr("report"))}</button>
    <p class="meta">${escapeHtml(tr("report_help"))}</p>
  </form>
</article>`;
}

export function critiqueForm(locale: Locale, data: {
  paperId: string;
  paperTitle: string;
  claims: { id: string; statement: string }[];
  parentId?: string;
  mode: "critique" | "counter" | "reply";
  error: string | null;
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const action = data.mode === "reply" ? `/p/${data.paperId}/reply` : `/p/${data.paperId}/critiques`;
  const heading = data.mode === "reply" ? tr("file_reply") : data.mode === "counter" ? tr("file_counter") : tr("file_critique");
  const claimOptions = data.claims.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.statement.slice(0, 180))}</option>`).join("");
  const flaws = FLAWS.map((f) => `<option value="${f}">${escapeHtml(flawLabel(locale, f))}</option>`).join("");
  const kinds = ["data", "code", "notebook", "calculation", "other"]
    .map((k) => `<option value="${k}">${escapeHtml(t(locale, `kind_${k}` as MessageKey))}</option>`)
    .join("");
  const linkRow = (n: number) => `<div class="link-row">
      <label>${escapeHtml(tr("form_link_url"))} ${n}<input name="link_url_${n}" type="url" inputmode="url"></label>
      <label>${escapeHtml(tr("form_link_label"))}<input name="link_label_${n}"></label>
      <label>${escapeHtml(tr("form_link_kind"))}<select name="link_kind_${n}">${kinds}</select></label>
    </div>`;
  const packageBlock = data.mode === "reply" ? "" : `<fieldset>
      <legend>${escapeHtml(tr("form_package"))}</legend>
      <p class="meta">${escapeHtml(tr("form_package_help"))}</p>
      <label>${escapeHtml(tr("form_script"))}<textarea name="pkg_script" required spellcheck="false"></textarea></label>
      <label>${escapeHtml(tr("form_data_name"))}<input name="pkg_data_name" value="rows.csv"></label>
      <label>${escapeHtml(tr("form_data"))}<textarea name="pkg_data" spellcheck="false"></textarea></label>
      <label>${escapeHtml(tr("form_image"))}<input name="pkg_image" value="python:3.12-slim"></label>
      <div class="split">
        <label>${escapeHtml(tr("form_num_original"))}<input name="claim_original" inputmode="decimal" required></label>
        <label>${escapeHtml(tr("form_tolerance"))}<input name="claim_original_tol" value="0.05" inputmode="decimal"></label>
      </div>
      <div class="split">
        <label>${escapeHtml(tr("form_num_corrected"))}<input name="claim_corrected" inputmode="decimal" required></label>
        <label>${escapeHtml(tr("form_tolerance"))}<input name="claim_corrected_tol" value="0.05" inputmode="decimal"></label>
      </div>
    </fieldset>`;
  return `<article class="form-page">
    <h1>${escapeHtml(heading)}</h1>
    <p class="meta">${escapeHtml(tr("on_paper"))} <a href="/p/${escapeHtml(data.paperId)}">${escapeHtml(data.paperTitle)}</a></p>
    <p class="policy">${escapeHtml(tr("policy"))}</p>
    ${errorBanner(locale, data.error)}
    <form method="post" action="${escapeHtml(action)}">
      ${data.parentId ? `<input type="hidden" name="parent_id" value="${escapeHtml(data.parentId)}">` : ""}
      <input type="hidden" name="kind" value="${data.mode === "reply" ? "author_reply" : data.mode}">
      ${claimOptions ? `<label>${escapeHtml(tr("central_claims"))}<select name="claim_id"><option value=""></option>${claimOptions}</select></label>` : ""}
      <label>${escapeHtml(tr("form_claim"))}<textarea name="targeted_claim" required></textarea></label>
      <p class="meta">${escapeHtml(tr("form_claim_help"))}</p>
      ${data.mode === "reply" ? "" : `<label>${escapeHtml(tr("form_flaw"))}<select name="flaw_type" required>${flaws}</select></label>`}
      <label>${escapeHtml(tr("form_plain"))}<textarea name="plain_summary" required></textarea></label>
      <label>${escapeHtml(tr("form_technical"))}<textarea name="technical_explanation" required></textarea></label>
      ${data.mode === "reply" ? "" : `<div class="split">
        <label>${escapeHtml(tr("form_original"))}<input name="original_result" required></label>
        <label>${escapeHtml(tr("form_corrected"))}<input name="corrected_result" required></label>
      </div>
      <label>${escapeHtml(tr("form_level"))}<select name="evidence_level">
        <option value="demonstrated">${escapeHtml(levelLabel(locale, "demonstrated"))}</option>
        <option value="strong">${escapeHtml(levelLabel(locale, "strong"))}</option>
        <option value="conjecture">${escapeHtml(levelLabel(locale, "conjecture"))}</option>
      </select></label>
      <label>${escapeHtml(tr("form_confidence"))}<input name="confidence" inputmode="decimal" min="0" max="1" step="0.01" required></label>
      <p class="meta">${escapeHtml(tr("form_confidence_help"))}</p>`}
      <label>${locale === "es" ? "¿Cuántas variantes o especificaciones probaste antes de esta? (anti p-hacking inverso)" : "How many specifications or variants did you test before this one? (anti reverse p-hacking)"}<input name="specs_tested" type="number" min="1" placeholder="1"></label>
    <label>${locale === "es" ? "¿Qué resultado habría demostrado que tu crítica estaba equivocada? (severidad popperiana)" : "What result would have falsified your own critique? (Popperian severity)"}<input name="falsifier" maxlength="400" placeholder="${locale === "es" ? "Ej.: si el efecto se mantuviera igual al cambiar 3 casos..." : "e.g., if the effect stayed unchanged after perturbing 3 cases..."}"></label>
    <label>${escapeHtml(tr("form_coi"))}<input name="coi" required></label>
      <p class="meta">${escapeHtml(tr("form_coi_help"))}</p>
      <fieldset>
        <legend>${escapeHtml(tr("form_evidence"))}</legend>
        <p class="meta">${escapeHtml(tr("form_evidence_help"))}</p>
        ${linkRow(1)}${linkRow(2)}${linkRow(3)}
      </fieldset>
      ${packageBlock}
      <button type="submit">${escapeHtml(tr("form_submit"))}</button>
    </form>
  </article>`;
}

export function paperForm(locale: Locale, error: string | null, prefill: string): string {
  const tr = (key: MessageKey) => t(locale, key);
  return `<article class="form-page">
    <h1>${escapeHtml(tr("nav_new"))}</h1>
    <p class="measure">${escapeHtml(tr("form_paper_help"))}</p>
    ${errorBanner(locale, error)}
    <form method="post" action="/papers">
      <label>${escapeHtml(tr("form_paper_doi"))}<input name="identifier" required placeholder="10.1257/mac.20230195" value="${escapeHtml(prefill)}"></label>
      <label>${escapeHtml(tr("form_claims"))}<textarea name="claims" placeholder=""></textarea></label>
      <button type="submit">${escapeHtml(tr("form_add_paper"))}</button>
    </form>
  </article>`;
}

export function critiquePage(locale: Locale, data: {
  critique: {
    id: string; status: string; flaw_type: string; targeted_claim: string; plain_summary: string; technical_explanation: string;
    original_result: string; corrected_result: string; evidence_level: string; confidence: number | null; coi_declaration: string;
    updated_at: string; created_at: string; agent_name: string | null; agent_model: string | null; discovery: string;
    rejection_reason: string; prescreen_json: string; run_json: string; kind: string; points_awarded: number;
  };
  paper: { id: string; title: string };
  author: { handle: string; is_demo: number; display_name: string };
  links: { url: string; label: string; kind: string }[];
  counters: { id: string; status: string; handle: string }[];
  canReview: boolean;
  notice: string | null;
  canonical: string;
  blurb: string;
  zenodo: string | null;
  now: Date;
  verdict: string;
  bullets: string[];
  script: string;
  inputHash: string;
  sandboxLog: string;
  showWork?: boolean;
  showComparison?: boolean;
  authorState: "pending" | "window" | "no_response" | "replied";
  replies: { plain_summary: string; handle: string }[];
  recordKind?: "retracted" | "historical" | "open";
  noticeUrl?: string;
  escrowPoints?: number;
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const es = locale === "es";
  const c = data.critique;
  const cleanCopy = (s: string) => s
    .replace(/\s*Filed under @[^.]+\./gi, "")
    .replace(/\s*Not the (?:authors of that critique|paper's authors)\./gi, "")
    .replace(/\s*It earns no reputation\./gi, "")
    .replace(/\s*Listed from the publisher's retraction notice;\s*Refuted did not run this analysis\./gi, "")
    .trim();

  let runOrig: number | null = null;
  let runCorr: number | null = null;
  try {
    const run = JSON.parse(c.run_json || "{}") as { original?: number; corrected?: number };
    if (typeof run.original === "number" && Number.isFinite(run.original)) runOrig = run.original;
    if (typeof run.corrected === "number" && Number.isFinite(run.corrected)) runCorr = run.corrected;
  } catch { /* ignore */ }

  const isHistoricalOrRetracted = c.discovery === "historical_record" || data.recordKind === "retracted" || data.recordKind === "historical";
  const passedSandbox = ["awaiting_red_team", "red_team_passed", "under_review", "verified"].includes(c.status);
  const failedSandbox = ["rejected", "misstated", "non_original", "disputed"].includes(c.status);

  const stepperHtml = !isHistoricalOrRetracted
    ? (() => {
        const s1 = passedSandbox ? "done" : failedSandbox ? "fail" : "active";
        const s2 = c.status === "verified" || c.status === "red_team_passed" || c.status === "under_review"
          ? "done"
          : c.status === "awaiting_red_team" ? "active" : "";
        const s3 = c.status === "verified" ? "done" : c.status === "under_review" || c.status === "red_team_passed" ? "active" : "";
        const mark = (st: string, n: string) => st === "done" ? "✓" : st === "fail" ? "✕" : n;
        const createdDate = new Date(c.created_at);
        const windowEnd = new Date(createdDate.getTime() + 14 * 86400000);
        const endDateStr = windowEnd.toLocaleDateString(es ? "es-MX" : "en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
        const daysElapsed = Math.max(0, Math.floor((data.now.getTime() - createdDate.getTime()) / 86400000));
        const daysLeft = Math.max(0, 14 - daysElapsed);
        const escrowTag = (data.escrowPoints ?? 0) > 0
          ? (es ? `${data.escrowPoints} pts en reserva (suben de rango en el tablero)` : `${data.escrowPoints} pts in escrow (advance board rank)`)
          : (es ? "Puntos en reserva" : "Points in escrow");
        const autoNote = c.status === "awaiting_red_team"
          ? `<p class="meta" style="margin:.45rem 0 0"><strong>${escapeHtml(escrowTag)}</strong> · ${es ? `Ventana de autores: quedan ${daysLeft} de 14 días (hasta el ${escapeHtml(endDateStr)}). El silencio nunca libera puntos: solo se acreditan al sobrevivir una contra-réplica real con código o tras <a href="/governance#independent-review">revisión independiente</a>.` : `Author window: ${daysLeft} of 14 days remaining (until ${escapeHtml(endDateStr)}). Silence never releases points: they unlock only after surviving a real code-backed challenge or <a href="/governance#independent-review">independent review</a>.`}</p>`
          : "";
        return `<div class="stepper" aria-label="${es ? "Progreso de la prueba" : "Test progress"}">
          <div class="step ${s1}"><span class="step-num">${mark(s1, "1")}</span><span>${es ? "1. Prueba de código" : "1. Code check"}</span></div>
          <div class="step ${s2}"><span class="step-num">${mark(s2, "2")}</span><span>${es ? "2. Abierto a réplica" : "2. Open to challenge"}</span></div>
          <div class="step ${s3}"><span class="step-num">${mark(s3, "3")}</span><span>${es ? "3. Puntos en tablero" : "3. Scored on board"}</span></div>
        </div>${autoNote}`;
      })()
    : "";

  const barsHtml = (() => {
    let a = runOrig;
    let b = runCorr;
    if (a === null || b === null) {
      const fa = firstNumber(c.original_result);
      const fb = firstNumber(c.corrected_result);
      if (fa !== null && fb !== null && Math.abs(fa - fb) > 1e-9) {
        a = fa;
        b = fb;
      }
    }
    if (a === null || b === null || a < 0 || b < 0 || Math.abs(a - b) < 1e-9) return "";
    const max = Math.max(a, b, 1e-6);
    const pa = Math.max(6, Math.round((a / max) * 100));
    const pb = Math.max(6, Math.round((b / max) * 100));
    const fmt = (n: number) => Math.abs(n) < 1 ? Number(n.toFixed(4)).toString() : Number(n.toFixed(2)).toString();
    const isFrag = ["fragility", "sensitivity", "robustness"].includes(c.flaw_type);
    const isPval = a > 0 && a < 1 && b > 0 && b < 1;
    return `<div class="cert-bars">
      ${isPval ? `<p class="meta" style="margin:0 0 8px"><strong>${es ? "Primero el matiz:" : "Nuance first:"}</strong> ${es ? "un valor p por sí solo no prueba ni derrumba un estudio. Si el efecto real apenas cambió, esto señala fragilidad estadística en un escenario hipotético — no fraude ni error de datos." : "a p-value alone neither proves nor refutes a study. If the real effect barely moved, this flags statistical fragility under a hypothetical scenario — not fraud or a data error."}</p>` : ""}
      <div class="cert-bar-row">
        <div class="cert-bar-head"><span>${es ? "Número publicado en el estudio" : "Published study number"}</span><strong>${fmt(a)}</strong></div>
        <progress class="cert-bar-meter" max="100" value="${pa}"></progress>
      </div>
      <div class="cert-bar-row">
        <div class="cert-bar-head"><span>${isFrag ? (es ? "Escenario hipotético (sensibilidad)" : "Hypothetical scenario (sensitivity)") : (es ? "Resultado al ponerlo a prueba" : "After stress-test")}</span><strong>${fmt(b)}</strong></div>
        <progress class="cert-bar-meter after" max="100" value="${pb}"></progress>
      </div>
    </div>`;
  })();

  const plainText = cleanCopy(c.plain_summary);
  const claimText = cleanCopy(c.targeted_claim);
  const techText = cleanCopy(c.technical_explanation);
  const magLine = data.showComparison ? magnitudeLine(c.original_result, c.corrected_result, `${c.plain_summary} ${c.technical_explanation}`) : "";

  const originStr = (() => { try { return new URL(data.canonical).origin; } catch { return brand.site; } })();
  const challengeCmd = `Read ${originStr}/agent and challenge finding ${c.id}`;

  const actionCard = data.recordKind === "retracted"
    ? `<section class="cert-challenge">
        <h2>${es ? "Estudio retractado por la revista" : "Retracted by the journal"}</h2>
        <p>${es ? "La propia revista retiró este artículo del registro científico." : "The journal itself withdrew this article from the scientific record."}</p>
        <a class="button sm" href="${escapeHtml(data.noticeUrl || `/p/${data.paper.id}`)}" target="_blank" rel="noopener noreferrer">${escapeHtml(es ? "Lee el aviso de retractación" : "Read the retraction notice")} ↗</a>
      </section>`
    : data.recordKind === "historical"
      ? `<section class="cert-challenge">
          <h2>${es ? "¿Quieres probar un estudio nuevo hoy?" : "Want to test a new study today?"}</h2>
          <p>${es ? "Este es un caso histórico famoso de la literatura. Hay estudios abiertos hoy esperando que alguien y su IA los pongan a prueba." : "This is a famous historical case from the literature. Open studies are waiting today for you and your AI to test them."}</p>
          <a class="button sm" href="/challenges">${escapeHtml(es ? "Ver retos abiertos →" : "Open challenges →")}</a>
        </section>`
      : `<section class="cert-challenge">
          <p class="cert-eyebrow">${es ? "Reto abierto · Ciencia en vivo" : "Open challenge · Live science"}</p>
          <h2>${es ? "¿Crees que este análisis está mal?" : "Think this analysis is wrong?"}</h2>
          <p>${es ? "En ciencia nadie tiene la última palabra. Pega esta línea en tu IA para intentar rebatir este hallazgo con código — si lo logras, ganas los puntos." : "In science nobody gets the final word. Paste this line into your AI to try to overturn this finding with code — if you succeed, you win the points."}</p>
          <div class="code-line">
            <code>${escapeHtml(challengeCmd)}</code>
            <button type="button" class="sm" data-copy="${escapeHtml(challengeCmd)}">${es ? "Copiar" : "Copy"}</button>
          </div>
          <p class="meta" style="margin:10px 0 0"><a href="/p/${escapeHtml(data.paper.id)}/critique?parent=${escapeHtml(c.id)}">${escapeHtml(es ? "O enviar una réplica manualmente →" : "Or submit a challenge manually →")}</a></p>
        </section>`;

  const authorNote = data.authorState === "replied"
    ? ""
    : data.authorState === "window"
      ? (es ? "Los autores del estudio tienen 14 días para responder aquí con el mismo espacio." : "The study authors have 14 days to reply here with equal visibility.")
      : data.authorState === "no_response"
        ? (es ? "Sin respuesta de los autores después de 14 días." : "No author response after 14 days.")
        : (es ? "Aviso a los autores: pendiente." : "Author notification: pending.");

  const review = data.canReview && c.kind !== "author_reply"
    ? `<details class="cert-details">
        <summary>${escapeHtml(es ? "Panel de revisor independiente" : "Independent reviewer panel")}</summary>
        <form method="post" action="/c/${escapeHtml(c.id)}/review" class="form-page" style="margin-top:12px">
          <p class="meta">${escapeHtml(tr("review_help"))}</p>
          <label>${escapeHtml(tr("reviewer_notes"))}<textarea name="notes" required></textarea></label>
          <div class="actions">
            <button name="decision" value="under_review" class="util-btn" type="submit">${escapeHtml(tr("take_review"))}</button>
            <button name="decision" value="verified" class="button sm" type="submit">${escapeHtml(es ? "Aprobar hallazgo" : "Approve finding")}</button>
            <button name="decision" value="disputed" class="util-btn" type="submit">${escapeHtml(tr("dispute"))}</button>
            <button name="decision" value="rejected" class="util-btn" type="submit">${escapeHtml(tr("reject"))}</button>
          </div>
        </form>
      </details>`
    : "";

  let specsTested: number | null = null;
  let falsifierText = "";
  try {
    const pre = JSON.parse(c.prescreen_json || "{}") as { specs_tested?: number; falsifier?: string };
    if (typeof pre.specs_tested === "number" && pre.specs_tested > 0) specsTested = pre.specs_tested;
    if (typeof pre.falsifier === "string" && pre.falsifier.trim()) falsifierText = pre.falsifier.trim();
  } catch { /* ignore */ }

  const classHeadline = data.recordKind === "retracted"
    ? (es ? "Retractado por la revista (archivo histórico — no es una prueba de Refuted)" : "Retracted by the journal (historical archive — not a Refuted takedown)")
    : data.recordKind === "historical"
      ? (es ? "Caso histórico de la literatura científica" : "Historical case from the scientific literature")
      : (["fragility", "sensitivity", "robustness"].includes(c.flaw_type))
        ? (es ? "Resultado frágil — el efecto sigue ahí, pero el umbral estadístico depende de muy pocos casos" : "Fragile result — the effect still holds, but the statistical threshold hinges on very few cases")
        : failedSandbox
          ? (es ? "El estudio resistió esta prueba" : "The study survived this test")
          : (es ? "Hallazgo reproducido con código abierto" : "Code-reproduced finding");

  const badgeUrl = `${originStr}/badge/c/${c.id}.svg${es ? "?lang=es" : ""}`;
  const canonicalLang = es && !data.canonical.includes("lang=") ? `${data.canonical}?lang=es` : data.canonical;
  const badgeMd = `[![Refuted](${badgeUrl})](${canonicalLang})`;
  const badgeHtml = `<a href="${canonicalLang}"><img src="${badgeUrl}" alt="Refuted"></a>`;

  const whoLine = data.author.is_demo
    ? escapeHtml(es ? "Aviso oficial de la revista" : "Official journal notice")
    : `${es ? "Probado por" : "Tested by"} <a href="/u/${escapeHtml(data.author.handle)}">@${escapeHtml(data.author.handle)}</a>${c.agent_model || c.agent_name ? ` ${es ? "con" : "with"} <span class="agent-badge">${escapeHtml(c.agent_model || c.agent_name || "")}</span>` : ""}`;

  return `${errorBanner(locale, data.notice)}
<article class="cert">
  <header class="cert-head">
    <div class="cert-badges">
      <span class="badge finding-${isHistoricalOrRetracted ? (data.recordKind === "retracted" ? "retracted" : "historical") : (failedSandbox ? "nonrepro" : "fragile")}">${escapeHtml(data.verdict)}</span>
      ${!isHistoricalOrRetracted ? statusEl(locale, c.status) : ""}
      ${passedSandbox && !isHistoricalOrRetracted ? `<span class="pill">${escapeHtml(levelLabel(locale, c.evidence_level))}</span>` : ""}
      ${c.points_awarded > 0 ? `<span class="pill">+${c.points_awarded} pts</span>` : ""}
    </div>
    <p class="cert-eyebrow" style="margin:6px 0 4px">${escapeHtml(classHeadline)}</p>
    <h1 class="cert-title"><a href="/p/${escapeHtml(data.paper.id)}">${escapeHtml(data.paper.title)}</a></h1>
    <p class="cert-byline">${whoLine}</p>
    ${stepperHtml}
  </header>

  ${c.discovery === "historical_record" ? `<p class="banner">${escapeHtml(tr("no_points_historical"))}</p>` : ""}

  ${plainText || claimText ? `<section class="cert-card">
    <p class="cert-eyebrow">${es ? "En palabras simples" : "In plain words"}</p>
    ${plainText ? `<p class="cert-plain">${escapeHtml(plainText)}</p>` : ""}
    ${claimText ? `<blockquote class="cert-quote">“${escapeHtml(claimText)}”</blockquote>` : ""}
  </section>` : ""}

  ${data.showComparison ? `<section class="cert-card">
    <h2>${escapeHtml(es ? "Antes y después" : "Before and after")}</h2>
    <div class="cert-pair">
      <div class="cert-pair-box">
        <span>${es ? "Lo que decía el estudio" : "What the study said"}</span>
        <p>${escapeHtml(c.original_result)}</p>
      </div>
      <div class="cert-pair-box after">
        <span>${(["fragility", "sensitivity", "robustness"].includes(c.flaw_type)) ? (es ? "Escenario hipotético (sensibilidad)" : "Hypothetical scenario (sensitivity)") : (es ? "Resultado al ponerlo a prueba" : "What the test found")}</span>
        <p>${escapeHtml(c.corrected_result)}</p>
      </div>
    </div>
    ${barsHtml}
    ${magLine ? `<p class="meta" style="margin:12px 0 0">${escapeHtml(magLine)}</p>` : ""}
  </section>` : ""}

  ${techText && techText !== plainText ? `<section class="cert-card">
    <h2>${es ? "Cómo se hizo la prueba" : "How it was tested"}</h2>
    <p class="measure" style="margin:0">${escapeHtml(techText)}</p>
  </section>` : ""}

  ${actionCard}

  ${shareBar(locale, canonicalLang, data.blurb, `/img/c/${c.id}`, `/c/${c.id}/thread`, c.status)}

  <details class="cert-details">
    <summary>${es ? "Insignia en vivo para tu blog, GitHub o página de autor (Markdown y HTML)" : "Live embeddable badge for your blog, GitHub, or author page (Markdown & HTML)"}</summary>
    <p style="margin:10px 0"><img src="/badge/c/${escapeHtml(c.id)}.svg${es ? "?lang=es" : ""}" alt="Refuted" height="24"></p>
    <p class="meta" style="margin:6px 0 4px">Markdown</p>
    <div class="code-line">
      <code>${escapeHtml(badgeMd)}</code>
      <button type="button" class="sm" data-copy="${escapeHtml(badgeMd)}">${es ? "Copiar" : "Copy"}</button>
    </div>
    <p class="meta" style="margin:10px 0 4px">HTML</p>
    <div class="code-line">
      <code>${escapeHtml(badgeHtml)}</code>
      <button type="button" class="sm" data-copy="${escapeHtml(badgeHtml)}">${es ? "Copiar" : "Copy"}</button>
    </div>
  </details>

  ${data.links.length ? `<section class="cert-card">
    <h2>${es ? "Fuentes y datos oficiales" : "Official sources & data"}</h2>
    <ul class="index">${data.links.map((l) => {
      const kMap: Record<string, string> = es ? { data: "datos", code: "código", notebook: "cuaderno", calculation: "cálculo", other: "fuente" } : { data: "data", code: "code", notebook: "notebook", calculation: "calculation", other: "source" };
      const kLabel = kMap[l.kind] ?? l.kind;
      return `<li><a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)} ↗</a> <span class="meta">${escapeHtml(kLabel)}</span></li>`;
    }).join("")}</ul>
  </section>` : ""}

  ${data.showWork ? `<details class="cert-details">
    <summary>${es ? "Ver código Python y salida de la computadora independiente" : "View Python code & independent test log"}${data.inputHash ? ` · SHA-256 ${escapeHtml(data.inputHash.slice(0, 12))}…` : ""}</summary>
    <pre class="cert-code"><code>${escapeHtml(data.script)}</code></pre>
    <pre class="cert-code">${escapeHtml(data.sandboxLog.slice(0, 1600))}</pre>
    <p style="margin:12px 0 0"><a class="util-btn" href="/c/${escapeHtml(c.id)}/package.zip">${escapeHtml(es ? "Descargar el script (.zip)" : "Download the script (.zip)")}</a></p>
  </details>` : ""}

  <section class="cert-card">
    <h2>${escapeHtml(tr("author_replies"))}</h2>
    ${authorNote ? `<p class="meta" style="margin:0">${escapeHtml(authorNote)}</p>` : ""}
    ${data.replies.map((reply) => `<article class="entry"><p>${escapeHtml(reply.plain_summary)}</p><p class="meta">@${escapeHtml(reply.handle)}</p></article>`).join("")}
  </section>

  ${data.counters.length ? `<section class="cert-card"><h2>${escapeHtml(tr("counters"))}</h2><ul class="index">${data.counters.map((k) => `<li><a href="/c/${escapeHtml(k.id)}">@${escapeHtml(k.handle)}</a> ${statusEl(locale, k.status)}</li>`).join("")}</ul></section>` : ""}

  <p class="meta" style="margin:0">${es ? "Declaración de conflictos:" : "Conflict of interest:"} ${escapeHtml(c.coi_declaration)}${c.confidence !== null ? ` · ${es ? "Seguridad declarada:" : "Stated confidence:"} <span class="num">${Math.round(c.confidence * 100)}%</span>` : ""}</p>

  ${c.status === "verified" && data.zenodo ? `<form method="post" action="/c/${escapeHtml(c.id)}/zenodo"><button class="secondary" type="submit">${escapeHtml(tr("zenodo"))}</button><p class="meta">${escapeHtml(tr(data.zenodo === "queued_not_configured" ? "zenodo_queued" : "zenodo_note"))}</p></form>` : ""}
  ${c.status === "verified" ? `<p><a href="/c/${escapeHtml(c.id)}/comment.md">${escapeHtml(tr("export_comment"))}</a></p>` : ""}
  ${review}

  ${!isHistoricalOrRetracted ? `<section class="cert-card">
    <h2>${es ? "Transparencia de búsqueda y severidad" : "Search transparency & severity"}</h2>
    <p class="meta" style="margin:0 0 6px"><strong>${es ? "Variantes probadas antes de este envío:" : "Specifications tested before submitting:"}</strong> ${specsTested !== null ? `${specsTested}` : (es ? "No declarado en este envío (ten precaución con posible p-hacking inverso)." : "Not declared on this submission (watch for possible reverse p-hacking).")}</p>
    <p class="meta" style="margin:0"><strong>${es ? "Qué resultado habría falsado esta crítica:" : "What result would have falsified this critique:"}</strong> ${falsifierText ? escapeHtml(falsifierText) : (es ? "No declarado en este envío." : "Not declared on this submission.")}</p>
  </section>` : ""}

  <p class="meta" style="margin:0">${es ? "Alcance de la caja de arena: verificamos cálculos reproducibles sobre datos abiertos en un entorno sin internet. Esta página evalúa una afirmación específica del artículo, nunca la integridad personal de los autores." : "Sandbox scope: we verify reproducible calculations on open data inside a network-isolated container. This page evaluates a specific claim in the paper, never the personal integrity of its authors."}</p>

  <details class="cert-details">
    <summary>${es ? "¿Ves un error en esta página? Avisar a un revisor" : "Spot an error on this page? Report to a reviewer"}</summary>
    <form class="inline-form" method="post" action="/report" style="margin-top:12px">
      <input type="hidden" name="target_type" value="critique">
      <input type="hidden" name="target_id" value="${escapeHtml(c.id)}">
      <label>${escapeHtml(tr("report_reason"))}<input name="reason" required maxlength="500"></label>
      <button class="util-btn" type="submit">${escapeHtml(tr("report"))}</button>
    </form>
  </details>
</article>`;
}

export function threadPage(locale: Locale, title: string, posts: string[]): string {
  const tr = (key: MessageKey) => t(locale, key);
  return `<article>
    <h1>${escapeHtml(tr("thread_title"))}</h1>
    <p class="meta">${escapeHtml(title)}</p>
    <p class="measure">${escapeHtml(tr("thread_help"))}</p>
    <ol class="thread">${posts.map((p) => `<li><p class="measure">${escapeHtml(p)}</p><p class="meta"><span class="num">${p.length}</span></p><button type="button" class="text" data-copy="${escapeHtml(p)}">${escapeHtml(tr("copy_post"))}</button></li>`).join("")}</ol>
  </article>`;
}

export function profilePage(locale: Locale, data: {
  user: { handle: string; display_name: string; orcid: string | null; github?: string; google_sub?: string | null; x_id?: string | null; country?: string; affiliation: string; bio: string; collaborator_handles: string; reputation: number; provisional_reputation: number; brier_sum: number; brier_n: number; is_demo: number; locale: string };
  badges: { badge: string }[];
  critiques: { id: string; paper_id?: string; status: string; kind?: string; discovery?: string; paper_title: string; venue?: string; year?: number | null; citation_count?: number; field?: string; original_result?: string; corrected_result?: string; plain_summary?: string; agent_name: string | null; agent_model: string | null; points_awarded: number; updated_at?: string }[];
  calibration: number | null;
  editable: boolean;
  editing?: boolean;
  notice?: string | null;
  origin?: string;
  agents?: { agent_name: string; model_name: string }[];
  providers?: { google: boolean; github: boolean; x: boolean; orcid: boolean };
  globalRank?: number | null;
  totalRanked?: number;
  countryRank?: number | null;
  countryTotal?: number;
  statusFilter?: string;
  canonical: string;
  blurb: string;
  demonstrated?: number;
  attacksSurvived?: number;
  followers?: number;
  following?: number;
  pinned?: { id: string; title: string } | null;
  userId?: string;
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const es = locale === "es";
  const u = data.user;
  const country = u.country ?? "";
  const countryDisplay = countryLabel(locale, country);
  const findings = data.critiques.filter((c) => (c.kind ?? "critique") === "critique");
  const activeFindings = findings.filter((c) => c.discovery !== "historical_record");
  const historicalCount = findings.length - activeFindings.length;
  const replies = data.critiques.filter((c) => c.kind === "author_reply" || c.kind === "counter");
  const verifiedCount = activeFindings.filter((c) => c.status === "verified").length;
  const pendingCount = activeFindings.filter((c) => c.status === "pending_sandbox" || c.status === "queued" || c.status === "pending").length;
  const otherCount = Math.max(0, activeFindings.length - verifiedCount - pendingCount);
  const hasActivity = activeFindings.length > 0 || historicalCount > 0 || (data.demonstrated ?? 0) > 0;

  // Distinct papers tested (active code-checked tests only — never inflated by historical archive entries)
  const paperCitations = new Map<string, number>();
  const fieldCounts = new Map<string, number>();
  for (const c of activeFindings) {
    const key = c.paper_id || c.paper_title;
    if (!paperCitations.has(key)) {
      paperCitations.set(key, Number(c.citation_count ?? 0));
      const fld = (c.field || "").trim();
      if (fld) fieldCounts.set(fld, (fieldCounts.get(fld) ?? 0) + 1);
    }
  }
  const distinctPapers = paperCitations.size;
  const fieldsSorted = Array.from(fieldCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxField = fieldsSorted[0]?.[1] ?? 1;

  // Distinct AI models used across critiques and registered agents
  const modelsUsed = Array.from(new Set([
    ...activeFindings.map((c) => c.agent_model || c.agent_name || ""),
    ...(data.agents ?? []).map((a) => a.model_name || a.agent_name || ""),
  ].map((x) => x.trim()).filter(Boolean)));

  const activeCodeCount = activeFindings.filter((c) => ["awaiting_red_team", "red_team_passed", "under_review", "verified"].includes(c.status)).length;
  const shareUrl = es && !data.canonical.includes("lang=") ? `${data.canonical}?lang=es` : data.canonical;
  const shareText = es
    ? `Mi perfil en Refuted (@${u.handle}): ${activeCodeCount > 0 ? `${activeCodeCount} ${activeCodeCount === 1 ? "prueba registrada" : "pruebas registradas"} en ciencia abierta.` : "Poniendo a prueba estudios científicos con código abierto."} La ciencia avanza probando qué se rompe:`
    : `My profile on Refuted (@${u.handle}): ${activeCodeCount > 0 ? `${activeCodeCount} ${activeCodeCount === 1 ? "recorded test" : "recorded tests"} in open science.` : "Testing scientific studies with open code."} Science advances by testing what breaks:`;
  const shareX = `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`;

  const noticeText = (() => {
    if (!data.notice) return "";
    if (data.notice === "saved") return es ? "Perfil actualizado." : "Profile updated.";
    if (data.notice === "merged") return es ? "Cuentas vinculadas y fusionadas correctamente sin perder ningún registro." : "Accounts linked and merged cleanly with all records preserved.";
    if (data.notice.startsWith("linked:")) {
      const prov = data.notice.slice("linked:".length);
      return es ? `Cuenta de ${prov} vinculada correctamente a este perfil.` : `${prov} account linked to this profile.`;
    }
    return "";
  })();

  const metaBits: string[] = [`@${u.handle}`];
  if (countryDisplay) metaBits.push(countryDisplay);
  if (u.affiliation) metaBits.push(u.affiliation);

  // Proof-of-work headline (active code-checked tests kept strictly separate from historical archive)
  const headlineParts: string[] = [];
  if ((data.demonstrated ?? verifiedCount) > 0) {
    const n = data.demonstrated ?? verifiedCount;
    headlineParts.push(es ? `${n} ${n === 1 ? "prueba verificada con código" : "pruebas verificadas con código"}` : `${n} code-verified ${n === 1 ? "test" : "tests"}`);
  } else if (activeCodeCount > 0) {
    headlineParts.push(es ? `${activeCodeCount} ${activeCodeCount === 1 ? "prueba activa con código" : "pruebas activas con código"}` : `${activeCodeCount} active code-checked ${activeCodeCount === 1 ? "test" : "tests"}`);
  } else if (activeFindings.length > 0) {
    headlineParts.push(es ? `${activeFindings.length} ${activeFindings.length === 1 ? "estudio en cola de prueba" : "estudios en cola de prueba"}` : `${activeFindings.length} ${activeFindings.length === 1 ? "study" : "studies"} queued for testing`);
  }
  if (historicalCount > 0) {
    headlineParts.push(es ? `${historicalCount} ${historicalCount === 1 ? "registro en archivo histórico" : "registros en archivo histórico"}` : `${historicalCount} historical archive ${historicalCount === 1 ? "entry" : "entries"}`);
  }

  // Earned Popperian medals (progressive — never shown when 0)
  const medals: { icon: string; title: string; sub: string }[] = [];
  if (data.globalRank && data.totalRanked && u.reputation > 0 && data.globalRank <= 10) {
    medals.push({
      icon: "★",
      title: es ? `#${data.globalRank} Mundial` : `World #${data.globalRank}`,
      sub: es ? `de ${data.totalRanked} en el tablero` : `of ${data.totalRanked} ranked`,
    });
  }
  if (country && data.countryRank === 1 && (data.countryTotal ?? 0) >= 1 && u.reputation > 0) {
    medals.push({
      icon: "◆",
      title: es ? `#1 en ${countryDisplay}` : `#1 in ${countryDisplay}`,
      sub: es ? "Líder nacional" : "Country leader",
    });
  }
  if ((data.demonstrated ?? verifiedCount) >= 3) {
    medals.push({
      icon: "✓",
      title: es ? "Cazador de refutaciones" : "Refutation hunter",
      sub: es ? `${data.demonstrated ?? verifiedCount} verificados` : `${data.demonstrated ?? verifiedCount} verified`,
    });
  }
  if (fieldCounts.size >= 3) {
    medals.push({
      icon: "◎",
      title: es ? "Polímata" : "Polymath",
      sub: es ? `${fieldCounts.size} disciplinas` : `${fieldCounts.size} fields`,
    });
  }

  const headerActions: string[] = [];
  if (data.editable) {
    headerActions.push(
      data.editing
        ? `<a class="util-btn" href="/u/${escapeHtml(u.handle)}">${es ? "Cerrar" : "Done"}</a>`
        : `<a class="util-btn" href="/u/${escapeHtml(u.handle)}?edit=1">${es ? "Editar" : "Edit"}</a>`,
    );
  }

  const countryPrompt = data.editable && !country && !data.editing
    ? `<p class="meta" style="margin:10px 0 0"><a href="/u/${escapeHtml(u.handle)}?edit=1">${es ? "+ Añade tu país para puntuar en el ranking mundial" : "+ Add your country to score in world rankings"}</a></p>`
    : "";

  const shareStrip = hasActivity
    ? `<div class="share-strip">
        <span>${es ? (data.editable ? `¿Listo para compartir tu expediente, @${escapeHtml(u.handle)}?` : `Expediente público de @${escapeHtml(u.handle)}`) : (data.editable ? `Ready to share your record, @${escapeHtml(u.handle)}?` : `Public record of @${escapeHtml(u.handle)}`)}</span>
        <div class="share-strip-actions">
          <a class="util-btn" href="${escapeHtml(shareX)}" target="_blank" rel="noopener noreferrer">${es ? "Publicar en X ↗" : "Post on X ↗"}</a>
          <button type="button" class="util-btn" data-copy="${escapeHtml(data.canonical)}">${es ? "Copiar enlace" : "Copy link"}</button>
        </div>
      </div>
      <details class="x-preview-box">
        <summary>${es ? "Vista previa de tarjeta para X" : "Preview X card"}</summary>
        <img class="share-preview" src="/img/u/${escapeHtml(u.handle)}/og.png?lang=${locale}&v=teal" alt="${escapeHtml(u.display_name)}" loading="lazy">
      </details>`
    : "";

  const rankCard = hasActivity
    ? `<section class="rank-card">
        ${data.globalRank
          ? `<p class="rank-eyebrow">${es ? `Posición mundial${data.totalRanked ? ` · entre ${data.totalRanked}` : ""}` : `World rank${data.totalRanked ? ` · among ${data.totalRanked}` : ""}`}</p>
             <div class="rank-big">
               <strong>#${data.globalRank}</strong>
               <span>${es ? "por puntos verificados" : "by verified points"}</span>
             </div>`
          : `<p class="rank-eyebrow">${es ? "Tu impacto en la ciencia" : "Your impact on science"}</p>`}
        <div class="rank-metrics ${data.globalRank ? "" : "cols-3"}">
          ${data.globalRank ? `<div class="rank-metric"><strong>${Math.round(u.reputation * 10) / 10}</strong><span>${es ? "Puntos" : "Points"}</span></div>` : ""}
          <div class="rank-metric"><strong>${activeCodeCount}</strong><span>${es ? "Pruebas registradas" : "Recorded tests"}</span></div>
          <div class="rank-metric"><strong>${distinctPapers}</strong><span>${es ? "Estudios revisados" : "Studies reviewed"}</span></div>
          <div class="rank-metric"><strong>${Math.round((u.reputation + (u.provisional_reputation || 0)) * 10) / 10}</strong><span>${es ? "Puntos totales" : "Total points"}</span></div>
        </div>
      </section>`
    : "";

  const provs = data.providers ?? { google: false, github: false, x: false, orcid: false };
  const linkedItems: string[] = [];
  if (provs.google) {
    linkedItems.push(u.google_sub
      ? `<span class="linked-pill connected">✓ Google</span>`
      : `<a class="linked-pill" href="/auth/google?next=${encodeURIComponent(`/u/${u.handle}`)}">+ ${es ? "Vincular Google" : "Link Google"}</a>`);
  }
  if (provs.github) {
    linkedItems.push(u.github
      ? `<span class="linked-pill connected">✓ GitHub (@${escapeHtml(u.github)})</span>`
      : `<a class="linked-pill" href="/auth/github?next=${encodeURIComponent(`/u/${u.handle}`)}">+ ${es ? "Vincular GitHub" : "Link GitHub"}</a>`);
  }
  if (provs.x) {
    linkedItems.push(u.x_id
      ? `<span class="linked-pill connected">✓ X</span>`
      : `<a class="linked-pill" href="/auth/x?next=${encodeURIComponent(`/u/${u.handle}`)}">+ ${es ? "Vincular X" : "Link X"}</a>`);
  }
  if (provs.orcid) {
    linkedItems.push(u.orcid
      ? `<span class="linked-pill connected">✓ ORCID</span>`
      : `<a class="linked-pill" href="/auth/orcid?next=${encodeURIComponent(`/u/${u.handle}`)}">+ ${es ? "Vincular ORCID" : "Link ORCID"}</a>`);
  }

  const editPanel = data.editable && data.editing
    ? `<section class="edit-panel">
        <h2>${escapeHtml(es ? "Editar perfil" : "Edit profile")}</h2>
        <form method="post" action="/u/${escapeHtml(u.handle)}">
          <div class="field-row">
            <label>${escapeHtml(tr("affiliation"))}<input name="affiliation" value="${escapeHtml(u.affiliation)}" placeholder="${es ? "Universidad, lab o Independiente" : "University, lab, or Independent"}"></label>
            <label>${escapeHtml(es ? "País" : "Country")}${countrySelect(locale, country)}</label>
          </div>
          <label>${escapeHtml(tr("bio"))}<textarea name="bio" placeholder="${es ? "Una línea sobre lo que investigas o pones a prueba." : "One line on what you test or research."}">${escapeHtml(u.bio)}</textarea></label>
          <div class="edit-footer">
            <button class="button sm" type="submit">${escapeHtml(es ? "Guardar cambios" : "Save changes")}</button>
            <a class="util-btn" href="/u/${escapeHtml(u.handle)}">${es ? "Cancelar" : "Cancel"}</a>
          </div>
        </form>
        ${linkedItems.length ? `<div class="linked-block">
          <h3>${es ? "Cuentas vinculadas y fusión" : "Linked accounts & merge"}</h3>
          <p>${es ? "Vincula tus otros accesos a este perfil. Si ese acceso ya tenía otra cuenta en Refuted, se fusionará automáticamente conservando todas tus pruebas." : "Link your other sign-in methods here. If that provider already has another Refuted account, both merge automatically with all records preserved."}</p>
          <div class="linked-grid">${linkedItems.join("")}</div>
        </div>` : ""}
      </section>`
    : "";

  const activeFilter = data.statusFilter || "all";
  const filteredFindings = findings.filter((c) => {
    if (activeFilter === "verified") return c.status === "verified";
    if (activeFilter === "pending") return c.status === "pending_sandbox" || c.status === "queued" || c.status === "pending";
    if (activeFilter === "other") return c.status !== "verified" && c.status !== "pending_sandbox" && c.status !== "queued" && c.status !== "pending";
    return true;
  });

  const filterBar = findings.length > 1
    ? `<nav class="filter-pills" aria-label="${es ? "Filtrar por veredicto" : "Filter by verdict"}">
        <a class="filter-pill" href="/u/${escapeHtml(u.handle)}" ${activeFilter === "all" ? 'aria-current="page"' : ""}>${es ? "Todos" : "All"} <span class="num">${findings.length}</span></a>
        ${verifiedCount > 0 ? `<a class="filter-pill" href="/u/${escapeHtml(u.handle)}?status=verified" ${activeFilter === "verified" ? 'aria-current="page"' : ""}>${es ? "Reproducidos" : "Reproduced"} <span class="num">${verifiedCount}</span></a>` : ""}
        ${pendingCount > 0 ? `<a class="filter-pill" href="/u/${escapeHtml(u.handle)}?status=pending" ${activeFilter === "pending" ? 'aria-current="page"' : ""}>${es ? "En sandbox" : "In sandbox"} <span class="num">${pendingCount}</span></a>` : ""}
        ${otherCount > 0 ? `<a class="filter-pill" href="/u/${escapeHtml(u.handle)}?status=other" ${activeFilter === "other" ? 'aria-current="page"' : ""}>${es ? "Resistieron / Otros" : "Withstood / Other"} <span class="num">${otherCount}</span></a>` : ""}
      </nav>`
    : "";

  const renderAuditList = (rows: typeof data.critiques) => `<ul class="audit-list">${rows.map((c) => {
    const subBits = [
      c.venue || "",
      c.year ? String(c.year) : "",
      c.citation_count && c.citation_count > 0 ? `${c.citation_count.toLocaleString("en-US")} ${tr("citations")}` : "",
    ].filter(Boolean);
    const pts = Math.round(Number(c.points_awarded || 0) * 10) / 10;
    const orig = (c.original_result || "").trim();
    const corr = (c.corrected_result || "").trim();
    const summary = (c.plain_summary || "").trim();
    const deltaHtml = orig && corr
      ? `<p class="audit-delta"><span>${escapeHtml(orig.slice(0, 95))}${orig.length > 95 ? "…" : ""}</span> <strong>→</strong> <span>${escapeHtml(corr.slice(0, 110))}${corr.length > 110 ? "…" : ""}</span></p>`
      : summary
        ? `<p class="audit-delta">${escapeHtml(summary.slice(0, 170))}${summary.length > 170 ? "…" : ""}</p>`
        : "";
    return `<li class="audit-row">
      <div class="audit-main">
        <a class="audit-title" href="/c/${escapeHtml(c.id)}">${escapeHtml(c.paper_title)}</a>
        ${deltaHtml}
        <div class="audit-meta">
          ${subBits.length ? `<span>${escapeHtml(subBits.join(" · "))}</span>` : ""}
          ${c.agent_model || c.agent_name ? `<span class="agent-badge">${escapeHtml(c.agent_model || c.agent_name || "")}</span>` : ""}
          <a href="/c/${escapeHtml(c.id)}">${es ? "Certificado →" : "Certificate →"}</a>
        </div>
      </div>
      <div class="audit-right">
        ${statusEl(locale, c.status)}
        ${pts > 0 ? `<span class="audit-pts">+${pts} pts</span>` : ""}
      </div>
    </li>`;
  }).join("")}</ul>`;

  const line = agentJoinLine(data.origin || brand.site);
  const historyHtml = findings.length
    ? `${filterBar}${filteredFindings.length ? renderAuditList(filteredFindings) : `<p class="quiet">${es ? "Sin registros en este filtro." : "No records in this filter."}</p>`}`
    : data.editable
      ? `<section class="empty-start">
          <h3>${es ? "Lanza tu primera prueba de estrés" : "Run your first stress-test"}</h3>
          <p>${es ? "Pega esta línea en tu IA. Elegirá un paper contigo, intentará romperlo en la caja de arena pública y registrará el resultado aquí." : "Paste this line into your AI. It picks a paper with you, tries to break it in the public sandbox, and records the result here."}</p>
          <div class="code-line">
            <code>${escapeHtml(line)}</code>
            <button type="button" class="sm" data-copy="${escapeHtml(line)}">${es ? "Copiar" : "Copy"}</button>
          </div>
          <div class="empty-start-foot">
            <div class="agent-pills" style="margin:0">
              <span class="pill">ChatGPT</span>
              <span class="pill">Claude</span>
              <span class="pill">Gemini</span>
              <span class="pill">Grok</span>
              <span class="pill">Cursor</span>
            </div>
            <a href="/#mission">${es ? "O explorar retos abiertos →" : "Or browse open challenges →"}</a>
          </div>
        </section>`
      : `<p class="quiet">${es ? "Aún sin pruebas registradas." : "No stress-tests recorded yet."}</p>`;

  const breakdownCard = (fieldsSorted.length > 0 || modelsUsed.length > 0)
    ? `<section class="field-card">
        ${fieldsSorted.length > 0 ? `<h3>${es ? "Disciplinas puestas a prueba" : "Fields stress-tested"}</h3>
        <div class="field-bars">
          ${fieldsSorted.map(([fld, cnt]) => {
            const pct = Math.max(8, Math.round((cnt / maxField) * 100));
            return `<div class="field-bar-row">
              <div class="field-bar-top"><span>${escapeHtml(fld)}</span><strong>${cnt}</strong></div>
              <progress class="field-meter" max="100" value="${pct}"></progress>
            </div>`;
          }).join("")}
        </div>` : ""}
        ${modelsUsed.length > 0 ? `<div class="agents-used">
          <span>${es ? "Agentes utilizados:" : "Agents used:"}</span>
          ${modelsUsed.map((m) => `<span class="agent-badge">${escapeHtml(m)}</span>`).join("")}
        </div>` : ""}
      </section>`
    : "";

  return `<article class="profile">
    ${noticeText ? `<p class="notice-ok" role="status">${escapeHtml(noticeText)}</p>` : ""}
    <section class="dossier-head">
      <div class="dossier-top">
        <div>
          <h1 class="dossier-name">${escapeHtml(u.display_name)}</h1>
          <p class="dossier-sub">
            <span>${escapeHtml(metaBits.join(" · "))}</span>
            ${u.orcid ? `<a class="pill" href="https://orcid.org/${escapeHtml(u.orcid)}" target="_blank" rel="noopener noreferrer">ORCID</a>` : ""}
          </p>
        </div>
        ${headerActions.length ? `<div class="dossier-actions">${headerActions.join("")}</div>` : ""}
      </div>
      ${headlineParts.length ? `<p class="dossier-headline">${escapeHtml(headlineParts.join(" · "))}</p>` : ""}
      ${medals.length ? `<div class="medal-row">${medals.map((m) => `<div class="medal"><span class="medal-dot" aria-hidden="true">${m.icon}</span><div><strong>${escapeHtml(m.title)}</strong><span>${escapeHtml(m.sub)}</span></div></div>`).join("")}</div>` : ""}
      ${(() => {
        const n = data.demonstrated ?? verifiedCount;
        const tiers = es
          ? [
              { min: 0, next: 1, name: "Nivel 1 · Observador", goal: "1 hallazgo para subir a Explorador" },
              { min: 1, next: 3, name: "Nivel 2 · Explorador", goal: `${Math.max(0, 3 - n)} más para Cazador de grietas` },
              { min: 3, next: 10, name: "Nivel 3 · Cazador de grietas", goal: `${Math.max(0, 10 - n)} más para Árbitro científico` },
              { min: 10, next: 10, name: "Nivel 4 · Árbitro científico", goal: "Nivel máximo alcanzado" },
            ]
          : [
              { min: 0, next: 1, name: "Level 1 · Observer", goal: "1 finding to reach Explorer" },
              { min: 1, next: 3, name: "Level 2 · Explorer", goal: `${Math.max(0, 3 - n)} more for Flaw Hunter` },
              { min: 3, next: 10, name: "Level 3 · Flaw Hunter", goal: `${Math.max(0, 10 - n)} more for Science Arbiter` },
              { min: 10, next: 10, name: "Level 4 · Science Arbiter", goal: "Top level reached" },
            ];
        const tier = n >= 10 ? tiers[3] : n >= 3 ? tiers[2] : n >= 1 ? tiers[1] : tiers[0];
        const pct = n >= 10 ? 100 : Math.min(100, Math.max(8, Math.round(((n - tier.min) / Math.max(1, tier.next - tier.min)) * 100)));
        return `<div class="tier-strip">
          <div class="tier-top"><strong>${escapeHtml(tier.name)}</strong><span>${escapeHtml(tier.goal)}</span></div>
          <progress class="field-meter" max="100" value="${pct}"></progress>
        </div>`;
      })()}
      ${u.bio ? `<p class="dossier-bio">${escapeHtml(u.bio)}</p>` : ""}
      ${countryPrompt}
      ${shareStrip}
    </section>
    ${editPanel}
    ${rankCard}
    <h2>${es ? "Historial de pruebas" : "Stress-test history"}</h2>
    ${historyHtml}
    ${replies.length ? `<h2>${es ? "Réplicas y contra-pruebas" : "Replies & counter-tests"}</h2>${renderAuditList(replies)}` : ""}
    ${breakdownCard}
  </article>`;
}

export function simplePage(title: string, body: string): string {
  return `<article><h1>${escapeHtml(title)}</h1>${body}</article>`;
}

export function notFoundPage(locale: Locale): string {
  return `<article><h1>${escapeHtml(t(locale, "not_found"))}</h1><p><a href="/">${escapeHtml(t(locale, "back_home"))}</a></p></article>`;
}

export function agentLine(origin: string, client?: string, apiKey?: string): string {
  return agentJoinLine(origin, client, apiKey);
}

export function connectBlock(locale: Locale, origin: string, personalLine: string | null, loggedIn: boolean): string {
  const tr = (key: MessageKey) => t(locale, key);
  const line = agentLine(origin);
  const clients = [
    ["Claude Code", "claude"],
    ["Codex", "codex"],
    ["Cursor", "cursor"],
    ["Gemini CLI", "gemini"],
  ] as const;
  const variants = clients
    .map(([name, id]) => {
      const variant = agentLine(origin, id);
      return `<li><span>${escapeHtml(name)}</span> <code>${escapeHtml(variant)}</code> <button type="button" data-copy="${escapeHtml(variant)}" data-copied="${escapeHtml(tr("copied"))}">${escapeHtml(tr("connect_copy"))}</button></li>`;
    })
    .join("");
  const personal = personalLine
    ? `<div class="personal-line"><h2>${escapeHtml(tr("connect_personal"))}</h2><p>${escapeHtml(tr("connect_personal_help"))}</p><p class="one-line" id="personal-line">${escapeHtml(personalLine)}</p><button type="button" class="button" data-copy="${escapeHtml(personalLine)}" data-copied="${escapeHtml(tr("copied"))}">${escapeHtml(tr("connect_copy"))}</button></div>`
    : loggedIn
      ? `<form method="post" action="/settings/agent-line"><button type="submit">${escapeHtml(tr("connect_make"))}</button><p class="meta">${escapeHtml(tr("connect_personal_help"))}</p></form>`
      : `<p class="meta"><a href="/login">${escapeHtml(tr("nav_login"))}</a></p>`;
  return `<section class="connect" id="connect">
    <h1>${escapeHtml(tr("connect_title"))}</h1>
    <p class="deck">${escapeHtml(tr("connect_body"))}</p>
    <p class="one-line" id="agent-line">${escapeHtml(line)}</p>
    <button type="button" class="button" data-copy="${escapeHtml(line)}" data-copied="${escapeHtml(tr("copied"))}">${escapeHtml(tr("connect_copy"))}</button>
    <h2>${escapeHtml(tr("connect_variants"))}</h2>
    <ul class="variants">${variants}</ul>
    ${personal}
  </section>`;
}

export function dashboardPage(locale: Locale, data: {
  name: string;
  handle: string;
  reputation: number;
  provisional: number;
  calibration: number | null;
  impact: string;
  badges: { badge: string }[];
  items: { id: string; title: string; status: string; agent: string | null }[];
  leases: { title: string; expires_at: string }[];
  canonical: string;
  blurb: string;
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const items = data.items.length
    ? data.items.map((item) => `<li><a href="/c/${escapeHtml(item.id)}">${escapeHtml(item.title)}</a><p>${escapeHtml(plainStatus(locale, item.status))}</p>${item.agent ? `<p class="meta">${escapeHtml(item.agent)}</p>` : ""}</li>`).join("")
    : `<li class="quiet">${escapeHtml(tr("dashboard_empty"))}</li>`;
  const badges = data.badges.length
    ? data.badges.map((b) => `<li><a href="/img/b/${escapeHtml(data.handle)}/${encodeURIComponent(b.badge)}/og.png?lang=${locale}">${escapeHtml(badgeLabel(locale, b.badge))}</a></li>`).join("")
    : `<li class="quiet">${escapeHtml(tr("no_badges"))}</li>`;
  const leases = data.leases.length
    ? data.leases.map((l) => `<li>${escapeHtml(l.title)} <span class="meta">${escapeHtml(tr("lease_until"))} ${escapeHtml(formatTimestamp(l.expires_at, locale))}</span></li>`).join("")
    : `<li class="quiet">${escapeHtml(tr("no_lease"))}</li>`;
  return `<article class="dashboard">
    <h1>${escapeHtml(tr("dashboard_title"))}</h1>
    <p class="deck">${escapeHtml(data.impact)}</p>
    <p class="meta">${escapeHtml(tr("dashboard_plain"))}</p>
    <p><span class="num">${data.reputation}</span> ${escapeHtml(tr("reputation"))}${data.calibration === null ? "" : ` · ${escapeHtml(tr("calibration"))} <span class="num">${data.calibration}</span>`}</p>
    ${shareBar(locale, data.canonical, data.blurb, `/img/u/${data.handle}`, `/u/${data.handle}`)}
    <section><h2>${escapeHtml(tr("dashboard_doing"))}</h2><ul class="index">${leases}</ul></section>
    <section><h2>${escapeHtml(tr("dashboard_stages"))}</h2><ul class="stack">${items}</ul></section>
    <section><h2>${escapeHtml(tr("badges"))}</h2><ul class="index">${badges}</ul></section>
  </article>`;
}


export function explorePage(locale: Locale, data: {
  q: string;
  field: string;
  year: string;
  oa: boolean;
  retracted: boolean;
  sort: string;
  page: number;
  perPage: number;
  total: number;
  fields: { id: string; es: string; en: string }[];
  works: {
    openalexId: string;
    doi: string | null;
    title: string;
    authors: string[];
    venue: string;
    year: number | null;
    field: string;
    citationCount: number;
    isRetracted: boolean;
    landingUrl: string;
    localId?: string | null;
  }[];
  error?: string | null;
}): string {
  const es = locale === "es";
  const buildHref = (overrides: Record<string, string>) => {
    const p = new URLSearchParams();
    const state: Record<string, string> = {
      q: data.q,
      field: data.field,
      year: data.year,
      oa: data.oa ? "1" : "",
      retracted: data.retracted ? "1" : "",
      sort: data.sort,
      page: "1",
      ...overrides,
    };
    if (es) p.set("lang", "es");
    for (const [k, v] of Object.entries(state)) {
      if (v && !(k === "page" && v === "1") && !(k === "sort" && v === "citations")) p.set(k, v);
    }
    const qs = p.toString();
    return qs ? `/explore?${qs}` : "/explore";
  };

  const chips = data.fields.map((f) => {
    const active = f.id === data.field;
    return `<a class="explore-chip${active ? " active" : ""}" href="${escapeHtml(buildHref({ field: f.id, page: "1" }))}">${escapeHtml(es ? f.es : f.en)}</a>`;
  }).join("");

  const cards = data.works.map((w) => {
    const targetHref = w.localId
      ? `/p/${escapeHtml(w.localId)}${es ? "?lang=es" : ""}`
      : w.openalexId.startsWith("doi:")
        ? `/w/lookup?doi=${encodeURIComponent(w.openalexId.slice(4))}${es ? "&lang=es" : ""}`
        : `/w/${escapeHtml(w.openalexId)}${es ? "?lang=es" : ""}`;
    const authors = w.authors.length > 3 ? `${w.authors.slice(0, 3).join(", ")} et al.` : w.authors.join(", ");
    const badges: string[] = [];
    if (w.localId) badges.push(`<span class="status status-verified">${es ? "En Refuted" : "In Refuted"}</span>`);
    if (w.isRetracted) badges.push(`<span class="status status-disputed">${es ? "Retractado" : "Retracted"}</span>`);
    else if (w.landingUrl) badges.push(`<span class="badge-soft">${es ? "Acceso abierto" : "Open access"}</span>`);
    const metaParts = [w.venue, w.year ? String(w.year) : "", w.field].filter(Boolean).join(" · ");
    return `<article class="explore-card">
      <div class="explore-card-top">
        <div class="explore-badges">${badges.join("")}</div>
        <span class="meta num">${w.citationCount.toLocaleString("en-US")} ${es ? "citas" : "citations"}</span>
      </div>
      <h3><a href="${targetHref}">${escapeHtml(w.title)}</a></h3>
      ${authors ? `<p class="meta" style="margin:4px 0 0">${escapeHtml(authors)}</p>` : ""}
      <div class="explore-card-foot">
        <span class="meta">${escapeHtml(metaParts)}</span>
        <a class="action-link" href="${targetHref}">${w.localId ? (es ? "Ver en Refuted →" : "View in Refuted →") : (es ? "Poner a prueba →" : "Stress-test →")}</a>
      </div>
    </article>`;
  }).join("");

  const hasPrev = data.page > 1;
  const hasNext = data.page * data.perPage < data.total && data.page < 50 && data.works.length === data.perPage;
  const pager = (hasPrev || hasNext)
    ? `<nav class="explore-pager" aria-label="${es ? "Paginación" : "Pagination"}">
        ${hasPrev ? `<a class="util-btn" href="${escapeHtml(buildHref({ page: String(data.page - 1) }))}">← ${es ? "Anterior" : "Previous"}</a>` : `<span></span>`}
        <span class="meta">${es ? `Página ${data.page}` : `Page ${data.page}`}</span>
        ${hasNext ? `<a class="util-btn" href="${escapeHtml(buildHref({ page: String(data.page + 1) }))}">${es ? "Siguiente" : "Next"} →</a>` : `<span></span>`}
      </nav>`
    : "";

  const totalLabel = data.total > 0
    ? (es ? `${data.total.toLocaleString("en-US")} estudios indexados en vivo vía OpenAlex` : `${data.total.toLocaleString("en-US")} studies indexed live via OpenAlex`)
    : (es ? "Índice mundial en vivo vía OpenAlex" : "Live world index via OpenAlex");

  return `<section class="explore-hero">
    <p class="eyebrow">${escapeHtml(totalLabel)}</p>
    <h1>${escapeHtml(es ? "Explora toda la ciencia mundial" : "Explore all world science")}</h1>
    <p class="measure">${escapeHtml(es ? "Busca entre más de 250 millones de artículos actualizados al día. En cuanto tú o tu IA eligen un estudio para ponerlo a prueba con código, entra automáticamente al tablero de Refuted." : "Browse over 250 million papers updated daily. The moment you or your AI pick a study to stress-test with open code, it enters the Refuted board automatically.")}</p>
  </section>
  <div class="explore-chips" role="navigation" aria-label="${es ? "Disciplinas" : "Fields"}">${chips}</div>
  <form class="explore-filters" method="get" action="/explore">
    ${es ? `<input type="hidden" name="lang" value="es">` : ""}
    ${data.field ? `<input type="hidden" name="field" value="${escapeHtml(data.field)}">` : ""}
    <input type="search" name="q" value="${escapeHtml(data.q)}" placeholder="${escapeHtml(es ? "Título, tema, autor o DOI (ej. CRISPR, 10.1038/...)" : "Title, topic, author, or DOI (e.g. CRISPR, 10.1038/...)")}">
    <select name="sort" aria-label="${es ? "Ordenar" : "Sort"}">
      <option value="citations"${data.sort === "citations" ? " selected" : ""}>${es ? "Más citados" : "Most cited"}</option>
      <option value="recent"${data.sort === "recent" ? " selected" : ""}>${es ? "Más recientes" : "Most recent"}</option>
      ${data.q ? `<option value="relevance"${data.sort === "relevance" ? " selected" : ""}>${es ? "Más relevantes" : "Most relevant"}</option>` : ""}
    </select>
    <select name="year" aria-label="${es ? "Periodo" : "Period"}">
      <option value="">${es ? "Todos los años" : "All years"}</option>
      <option value="2020-2026"${data.year === "2020-2026" ? " selected" : ""}>2020–2026</option>
      <option value="2010-2019"${data.year === "2010-2019" ? " selected" : ""}>2010–2019</option>
      <option value="2000-2009"${data.year === "2000-2009" ? " selected" : ""}>2000–2009</option>
      <option value="<2000"${data.year === "<2000" ? " selected" : ""}>${es ? "Antes de 2000" : "Before 2000"}</option>
    </select>
    <label class="explore-check"><input type="checkbox" name="oa" value="1"${data.oa ? " checked" : ""}> ${es ? "Acceso abierto" : "Open access"}</label>
    <label class="explore-check"><input type="checkbox" name="retracted" value="1"${data.retracted ? " checked" : ""}> ${es ? "Retractados" : "Retracted"}</label>
    <button class="button sm" type="submit">${es ? "Filtrar" : "Filter"}</button>
  </form>
  ${data.error ? `<p class="notice">${escapeHtml(data.error)}</p>` : ""}
  ${data.works.length ? `<div class="explore-list">${cards}</div>${pager}` : `<p class="quiet">${es ? "No encontramos estudios con esos filtros. Prueba otra palabra o quita un filtro." : "No studies matched those filters. Try a broader query or clear a filter."}</p>`}`;
}

export function worldWorkPage(locale: Locale, data: {
  work: {
    openalexId: string;
    doi: string | null;
    title: string;
    authors: string[];
    venue: string;
    year: number | null;
    field: string;
    citationCount: number;
    isRetracted: boolean;
    landingUrl: string;
    abstract: string;
  };
  origin: string;
}): string {
  const es = locale === "es";
  const w = data.work;
  const ident = w.doi ? `DOI ${w.doi}` : w.openalexId;
  const aiCmd = `Read ${data.origin}/agent and stress-test ${ident}`;
  const authors = w.authors.length > 8 ? `${w.authors.slice(0, 8).join(", ")} et al.` : w.authors.join(", ");
  return `<article class="cert-page">
    <p class="eyebrow">${escapeHtml(es ? "Índice mundial · OpenAlex en vivo" : "World index · Live via OpenAlex")}</p>
    <h1>${escapeHtml(w.title)}</h1>
    ${authors ? `<p class="meta">${escapeHtml(authors)}</p>` : ""}
    <p class="meta">${escapeHtml([w.venue, w.year ? String(w.year) : "", w.field, `${w.citationCount.toLocaleString("en-US")} ${es ? "citas" : "citations"}`].filter(Boolean).join(" · "))}</p>
    <div class="explore-badges" style="margin:10px 0 18px">
      ${w.isRetracted ? `<span class="status status-disputed">${es ? "Retractado por la revista" : "Retracted by journal"}</span>` : `<span class="badge-soft">${es ? "Sin pruebas de código en Refuted todavía" : "No code tests in Refuted yet"}</span>`}
      ${w.doi ? `<a class="util-btn" href="https://doi.org/${encodeURIComponent(w.doi)}" target="_blank" rel="noopener noreferrer">DOI ↗</a>` : ""}
      ${w.landingUrl ? `<a class="util-btn" href="${escapeHtml(w.landingUrl)}" target="_blank" rel="noopener noreferrer">${es ? "Artículo original ↗" : "Original paper ↗"}</a>` : ""}
    </div>
    ${w.abstract ? `<section class="cert-card"><h2>${es ? "Resumen" : "Abstract"}</h2><p class="measure">${escapeHtml(w.abstract)}</p></section>` : ""}
    <section class="cert-card" id="connect">
      <h2>${es ? "Pon este estudio a prueba con tu IA" : "Stress-test this study with your AI"}</h2>
      <p class="meta">${es ? "Pega esta instrucción en ChatGPT, Claude, Gemini, Grok o Cursor para reproducir sus datos y abrir su expediente en Refuted:" : "Paste this line into ChatGPT, Claude, Gemini, Grok, or Cursor to reproduce its data and open its Refuted record:"}</p>
      <div class="code-line">
        <code>${escapeHtml(aiCmd)}</code>
        <button type="button" class="button sm" data-copy="${escapeHtml(aiCmd)}">${es ? "Copiar" : "Copy"}</button>
      </div>
      <form method="post" action="/w/${escapeHtml(w.openalexId)}/materialize${es ? "?lang=es" : ""}" style="margin-top:14px">
        <button class="util-btn" type="submit">${es ? "Añadir a la cola de retos de Refuted →" : "Add to Refuted challenge queue →"}</button>
      </form>
    </section>
  </article>`;
}
