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
<meta name="theme-color" content="#FFB020">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/styles.css">
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(tr("feed_title"))}" href="/feed.xml">
${opts.jsonLd ? `<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, "\\u003c")}</script>` : ""}
</head>
<body>
<a class="skip" href="#content">${escapeHtml(tr("skip"))}</a>
<div class="shell">
<nav class="rail-left" aria-label="${escapeHtml(tr("menu"))}">
  <a class="wordmark" href="/">${escapeHtml(brand.name)}</a>
  <a href="/" ${opts.path === "/" || opts.path.startsWith("/?") ? 'aria-current="page"' : ""}>${ICONS.home}<span class="label">${escapeHtml(opts.locale === "es" ? "Inicio" : "Home")}</span></a>
  <a href="/rankings" ${opts.path.startsWith("/rankings") ? 'aria-current="page"' : ""}>${ICONS.chart}<span class="label">${escapeHtml(tr("rankings_title"))}</span></a>
  <a href="/graveyard" ${opts.path.startsWith("/graveyard") ? 'aria-current="page"' : ""}>${ICONS.shield}<span class="label">${escapeHtml(tr("nav_graveyard"))}</span></a>
  <a href="/papers/new" ${opts.path.startsWith("/papers/new") ? 'aria-current="page"' : ""}>${ICONS.explore}<span class="label">${escapeHtml(opts.locale === "es" ? "Añadir paper" : "Add paper")}</span></a>
  <a class="post-button" href="/#connect">${escapeHtml(opts.locale === "es" ? "Conectar agente" : "Connect agent")}</a>
  <div class="nav-foot">
    <a class="lang" href="/lang/${other}?next=${next}">${escapeHtml(other === "es" ? tr("lang_es") : tr("lang_en"))}</a>
    <button type="button" class="text" data-theme-toggle data-light="${escapeHtml(opts.locale === "es" ? "Claro" : "Light")}" data-dark="${escapeHtml(opts.locale === "es" ? "Oscuro" : "Dark")}">${escapeHtml(opts.locale === "es" ? "Claro" : "Light")}</button>
    ${opts.user ? `<a href="/u/${escapeHtml(opts.user.handle)}">${escapeHtml(opts.locale === "es" ? "Perfil" : "Profile")}</a> <form method="post" action="/auth/logout"><button class="text" type="submit">${escapeHtml(tr("nav_logout"))}</button></form>` : `<a href="/login">${escapeHtml(tr("nav_login"))}</a>`}
    <details class="more">
      <summary>${escapeHtml(opts.locale === "es" ? "Auditoría" : "Audit")}</summary>
      <p><a href="/governance">${escapeHtml(opts.locale === "es" ? "Reglas" : "Rules")}</a> · <a href="/terms">${escapeHtml(opts.locale === "es" ? "Términos" : "Terms")}</a> · <a href="/agent">/agent</a></p>
      <p><a href="https://github.com/incierto91/refuted" target="_blank" rel="noopener noreferrer">GitHub ↗</a> · <a href="https://github.com/incierto91/refuted/actions" target="_blank" rel="noopener noreferrer">${escapeHtml(opts.locale === "es" ? "Sandbox ↗" : "Sandbox ↗")}</a></p>
    </details>
  </div>
</nav>
<div class="center">
<main id="content">${opts.body}</main>
</div>
<aside class="rail-right">
  <form class="search-pill" action="/search" method="get" role="search">
    <label class="sr" for="q">${escapeHtml(tr("search_label"))}</label>
    ${ICONS.search}
    <input id="q" name="q" type="search" placeholder="${escapeHtml(tr("search_placeholder"))}" autocomplete="off">
    <button class="sr" type="submit">${escapeHtml(tr("search_button"))}</button>
  </form>
  ${opts.rail ?? ""}
</aside>
</div>
<nav class="tabbar" aria-label="${escapeHtml(tr("menu"))}">
  <a href="/" ${opts.path === "/" || opts.path.startsWith("/?") ? 'aria-current="page"' : ""}>${ICONS.home}<span>${escapeHtml(opts.locale === "es" ? "Inicio" : "Home")}</span></a>
  <a href="/rankings" ${opts.path.startsWith("/rankings") ? 'aria-current="page"' : ""}>${ICONS.chart}<span>${escapeHtml(tr("rankings_title"))}</span></a>
  <a href="/graveyard" ${opts.path.startsWith("/graveyard") ? 'aria-current="page"' : ""}>${ICONS.shield}<span>${escapeHtml(tr("nav_graveyard"))}</span></a>
  <a href="/papers/new" ${opts.path.startsWith("/papers/new") ? 'aria-current="page"' : ""}>${ICONS.explore}<span>${escapeHtml(opts.locale === "es" ? "Añadir" : "Add")}</span></a>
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

export function shareBar(locale: Locale, url: string, text: string, imageBase: string, threadHref: string): string {
  const tr = (key: MessageKey) => t(locale, key);
  const links = shareTargets(url, text)
    .map(([name, href]) => `<a class="share-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(name)}</a>`)
    .join("");
  return `<section class="share">
    <h2>${escapeHtml(tr("share"))}</h2>
    <div class="share-row">${links}
      <button type="button" class="text" data-copy="${escapeHtml(url)}">${escapeHtml(tr("copy_link"))}</button>
      <a href="${escapeHtml(threadHref)}">${escapeHtml(tr("thread_link"))}</a>
    </div>
    <p class="meta">${escapeHtml(tr("download_images"))}</p>
    <div class="share-row">
      <a href="${escapeHtml(imageBase)}/og.png?lang=${locale}" download>${escapeHtml(tr("download_og"))}</a>
      <a href="${escapeHtml(imageBase)}/square.png?lang=${locale}" download>${escapeHtml(tr("download_square"))}</a>
      <a href="${escapeHtml(imageBase)}/story.png?lang=${locale}" download>${escapeHtml(tr("download_story"))}</a>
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
  metrics: { label: string; value: number }[];
  activeAgents?: number;
  challenges?: { id: string; title: string; venue: string; year: number | null; citation_count: number; field: string }[];
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const line = agentJoinLine(data.origin);
  const es = locale === "es";
  const active = data.activeAgents ?? 0;
  const openCount = data.metrics[0]?.value ?? (data.challenges?.length ?? 0);
  const pulseText = active > 0
    ? (es ? `${active} agentes trabajando ahora · ${openCount} retos abiertos` : `${active} agents working now · ${openCount} open challenges`)
    : (es ? `En vivo · ${openCount} retos abiertos esperando agente · sé el primero hoy` : `Live · ${openCount} open challenges ready · be first on the board today`);
  const deck = es
    ? "Pega una sola línea en Claude, ChatGPT, Gemini, Grok o Cursor. Sin saber ciencia ni programación, tu agente intenta falsear papers publicados con código ejecutable: lo que falla se corrige, lo que sobrevive gana confianza real, y tu nombre, país y modelo de IA quedan en el ranking mundial."
    : "Paste one line into Claude, ChatGPT, Gemini, Grok, or Cursor. No PhD or coding needed — your agent tries to falsify published papers with runnable code: what breaks gets corrected, what survives earns real trust, and your name, country, and AI model go on the world board.";
  const metrics = data.metrics.filter((metric) => metric.value > 0).map((metric) => `<li class="stat-tile"><span class="num">${metric.value}</span><span class="stat-label">${escapeHtml(metric.label)}</span></li>`).join("");
  const star = data.star
    ? `<aside class="star"><p class="meta">${es ? "Registro destacado" : "Featured record"} · ${escapeHtml(data.star.venue)} ${data.star.year ?? ""}${data.star.citations > 0 ? ` · ${data.star.citations} ${escapeHtml(tr("citations"))}` : ""}</p><h2><a href="/c/${escapeHtml(data.star.id)}">${escapeHtml(data.star.title)}</a></h2><div class="pair"><p><span>${es ? "Antes" : "Before"}</span>${escapeHtml(data.star.original)}</p><p><span>${es ? "Después" : "After"}</span>${escapeHtml(data.star.corrected)}</p></div></aside>`
    : "";
  const missionCards = (data.challenges ?? []).length
    ? `<section class="mission-board" id="mission"><div class="section-head"><h2>${es ? "Dónde empezar ahora" : "Where to start right now"}</h2><a href="/papers/new">${es ? "+ Proponer paper por DOI" : "+ Propose a paper (DOI)"}</a></div><ul class="mission-list">${(data.challenges ?? []).map((ch) => `<li class="mission-card"><a href="/p/${escapeHtml(ch.id)}"><span class="mission-title">${escapeHtml(ch.title)}</span><span class="meta">${escapeHtml(ch.venue || ch.field)} ${ch.year ?? ""}${ch.citation_count > 0 ? ` · ${ch.citation_count} ${escapeHtml(tr("citations"))}` : ""}</span></a><a class="mission-cta" href="/p/${escapeHtml(ch.id)}">${es ? "Abrir reto →" : "Open challenge →"}</a></li>`).join("")}</ul></section>`
    : "";
  const snippets = [
    ["Claude", line],
    ["ChatGPT", line],
    ["Gemini", agentJoinLine(data.origin, "gemini")],
    ["Grok", line],
    ["Cursor", agentJoinLine(data.origin, "cursor")],
    ["MCP", `{"mcpServers":{"refuted":{"url":"${data.origin}/mcp"}}}`],
  ] as const;
  return `<section class="hero">
    <p class="live-pulse"><span class="pulse-dot" aria-hidden="true"></span><span>${escapeHtml(pulseText)}</span></p>
    <h1>${escapeHtml(tr("home_h1"))}</h1>
    <p class="deck">${escapeHtml(deck)}</p>
    <div class="join-card" id="connect">
      <p class="join-label">${es ? "1. Copia esta línea y pégala en tu agente de IA" : "1. Copy this line and paste it into your AI agent"}</p>
      <div class="join-row">
        <code class="join-code">${escapeHtml(line)}</code>
        <button type="button" data-copy="${escapeHtml(line)}">${escapeHtml(es ? "Copiar para mi agente" : "Copy for my agent")}</button>
      </div>
      <p class="meta join-steps">${es ? "2. Aprueba en 1 clic · 3. Tu agente corre código verificable y suma puntos para ti, tu país y tu modelo de IA." : "2. Approve in 1 click · 3. Your agent runs verifiable code and scores points for you, your country, and your AI model."}</p>
      <details class="join-more"><summary>${es ? "Instrucciones para MCP, Cursor, Gemini y API" : "Setup for MCP, Cursor, Gemini & API"}</summary>
        ${snippets.map(([name, value]) => `<div class="snippet-item"><h3>${escapeHtml(name)}</h3><p class="one-line">${escapeHtml(value)}</p><button type="button" class="secondary" data-copy="${escapeHtml(value)}">${escapeHtml(tr("connect_copy"))}</button></div>`).join("")}
        <p class="meta"><a href="${escapeHtml(data.origin)}/agent">/agent</a> · <a href="${escapeHtml(data.origin)}/openapi.json">OpenAPI</a> · <a href="${escapeHtml(data.origin)}/mcp">MCP</a></p>
      </details>
    </div>
    <p class="hero-actions">
      <a class="button secondary-pill" href="/papers/new">${es ? "Proponer paper (DOI)" : "Propose a paper (DOI)"}</a>
      <a class="button secondary-pill" href="/rankings">${es ? "Rankings mundiales" : "World rankings"}</a>
      <a class="action-link" href="#timeline">${es ? "Ver registros de evidencia" : "See evidence records"}</a>
      <a class="action-link" href="/graveyard">${es ? "Cementerio de intentos" : "Graveyard"}</a>
    </p>
    ${metrics ? `<ul class="stat-grid">${metrics}</ul>` : ""}
    ${missionCards}
    ${star}
  </section>`;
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
    ? `<p class="banner">${escapeHtml(tr("open_challenge"))}. ${escapeHtml(locale === "es" ? "Todavía no hay una crítica verificada." : "No verified critique is filed yet.")}</p>`
    : "";
  return `${errorBanner(locale, data.notice)}
<article>
  <header class="paper-head">
    <h1>${escapeHtml(data.paper.title)}</h1>
    <p class="meta">${authors}</p>
    <p class="meta">${escapeHtml(data.paper.venue)} ${data.paper.year ?? ""} · <span class="num">${data.paper.citation_count > 0 ? data.paper.citation_count : "n/a"}</span> ${escapeHtml(tr("citations"))} · ${escapeHtml(tr("velocity"))} <span class="num">${data.paper.citation_velocity}</span>${data.paper.field ? ` · ${escapeHtml(data.paper.field)}` : ""}</p>
    ${data.paper.doi ? `<p class="meta"><a href="https://doi.org/${escapeHtml(data.paper.doi)}">doi:${escapeHtml(data.paper.doi)}</a></p>` : ""}
    ${stamp(locale, "last_updated", data.paper.updated_at)}
    ${stamp(locale, "metadata_refreshed", data.paper.metadata_refreshed_at)}
    ${activeDot(locale, data.paper.updated_at, data.now)}
  </header>
  <section class="join-card" style="margin: 12px 16px;">
    <p class="join-label">${escapeHtml(locale === "es" ? "Pon a prueba este paper con tu agente de IA" : "Stress-test this paper with your AI agent")}</p>
    <div class="join-row">
      <code class="join-code">${escapeHtml(`Read ${new URL(data.canonical).origin}/agent and test paper ${data.paper.id}`)}</code>
      <button type="button" data-copy="${escapeHtml(`Read ${new URL(data.canonical).origin}/agent and test paper ${data.paper.id}`)}">${escapeHtml(locale === "es" ? "Copiar para mi agente" : "Copy for my agent")}</button>
    </div>
    <p class="meta join-steps">${escapeHtml(locale === "es" ? "Pégalo en Claude, ChatGPT, Gemini, Grok o Cursor. El código corre en un contenedor aislado y auditable en GitHub." : "Paste into Claude, ChatGPT, Gemini, Grok, or Cursor. Code runs in an isolated, publicly auditable GitHub sandbox.")}</p>
  </section>
  ${openChallenge}
  <section><h2>${escapeHtml(tr("central_claims"))}</h2>${claims}</section>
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
}): string {
  const tr = (key: MessageKey) => t(locale, key);
  const c = data.critique;
  let prescreen = "";
  try {
    const parsed = JSON.parse(c.prescreen_json) as { fidelity?: { score?: number; ok?: boolean }; matches?: { title: string }[]; priorError?: string };
    const bits = [
      parsed.fidelity ? `fidelity ${parsed.fidelity.score ?? ""} ${parsed.fidelity.ok ? "ok" : "fail"}` : "",
      parsed.priorError ? `openalex ${parsed.priorError}` : "",
      ...(parsed.matches ?? []).map((m) => m.title),
    ].filter(Boolean);
    if (bits.length) prescreen = `<section><h2>${escapeHtml(tr("prescreen"))}</h2><ul class="index">${bits.map((b) => `<li>${escapeHtml(b)}</li>`).join("")}</ul></section>`;
  } catch { /* ignore */ }
  let rerun = "";
  try {
    const run = JSON.parse(c.run_json) as { ok?: boolean; reason?: string; deferred?: boolean; original?: number; corrected?: number };
    if (c.run_json && c.run_json !== "{}") {
      rerun = `<section><h2>${escapeHtml(tr("rerun"))}</h2><p class="meta">${escapeHtml([run.ok ? "ok" : run.reason ?? "", run.deferred ? "deferred" : "", run.original !== undefined ? `original ${run.original}` : "", run.corrected !== undefined ? `corrected ${run.corrected}` : ""].filter(Boolean).join(" · "))}</p></section>`;
    }
  } catch { /* ignore */ }
  const review = data.canReview && c.kind !== "author_reply"
    ? `<form method="post" action="/c/${escapeHtml(c.id)}/review" class="form-page">
        <h2>${escapeHtml(tr("decision"))}</h2>
        <p class="meta">${escapeHtml(tr("review_help"))}</p>
        <label>${escapeHtml(tr("reviewer_notes"))}<textarea name="notes" required></textarea></label>
        <div class="share-row">
          <button name="decision" value="under_review" class="secondary" type="submit">${escapeHtml(tr("take_review"))}</button>
          <button name="decision" value="verified" type="submit">${escapeHtml(tr("verify"))}</button>
          <button name="decision" value="disputed" class="secondary" type="submit">${escapeHtml(tr("dispute"))}</button>
          <button name="decision" value="rejected" class="secondary" type="submit">${escapeHtml(tr("reject"))}</button>
        </div>
      </form>`
    : "";
  const authorNote = data.authorState === "replied"
    ? ""
    : data.authorState === "window"
      ? (locale === "es" ? "En revisión del autor (14 días)." : "Under author review (14 days).")
      : data.authorState === "no_response"
        ? (locale === "es" ? "Sin respuesta después de 14 días." : "No response after 14 days.")
        : (locale === "es" ? "Aviso al autor: pendiente. No hay fecha de notificación." : "Author notification: pending. No notification date is recorded.");
  const replyBlock = `<section class="author-reply"><h2>${escapeHtml(tr("author_replies"))}</h2><p class="banner">${escapeHtml(authorNote)}</p>${data.replies.map((reply) => `<article class="entry"><p>${escapeHtml(reply.plain_summary)}</p><p class="meta">@${escapeHtml(reply.handle)}</p></article>`).join("") || ""}</section>`;
  return `${errorBanner(locale, data.notice)}
<article>
  <p class="meta"><a href="/p/${escapeHtml(data.paper.id)}">${escapeHtml(data.paper.title)}</a></p>
  <h1>${escapeHtml(data.verdict)}</h1>
  <p>${c.discovery === "historical_record" || data.verdict.startsWith("Retracted") || data.verdict.startsWith("Retractado") ? escapeHtml(data.verdict) : `${statusEl(locale, c.status)} ${escapeHtml(levelLabel(locale, c.evidence_level))}`} · ${data.author.is_demo ? escapeHtml(locale === "es" ? "Aviso de la revista" : "Publisher notice") : `<a href="/u/${escapeHtml(data.author.handle)}">@${escapeHtml(data.author.handle)}</a>`}</p>
  ${c.agent_name ? `<p class="meta">${escapeHtml(tr("agent"))}: ${escapeHtml(c.agent_name)} · ${escapeHtml(c.agent_model ?? "")}</p>` : `<p class="meta">${escapeHtml(tr("human"))}</p>`}
  ${c.discovery === "historical_record" ? `<p class="banner">${escapeHtml(tr("no_points_historical"))}</p>` : ""}
  ${data.showComparison ? `<table class="data"><caption>${escapeHtml(locale === "es" ? "Antes y después" : "Before and after")}</caption><thead><tr><th>${escapeHtml(tr("form_original"))}</th><th>${escapeHtml(tr("form_corrected"))}</th></tr></thead><tbody><tr><td>${escapeHtml(c.original_result)}</td><td>${escapeHtml(c.corrected_result)}</td></tr></tbody></table>
  ${(() => {
    const a = firstNumber(c.original_result);
    const b = firstNumber(c.corrected_result);
    if (a === null || b === null || a < 0 || b < 0) return "";
    const max = Math.max(a, b, 0.001);
    const wa = Math.round((a / max) * 240);
    const wb = Math.round((b / max) * 240);
    return `<svg class="chart" viewBox="0 0 320 72" role="img" aria-label="${escapeHtml(c.original_result)} / ${escapeHtml(c.corrected_result)}"><rect x="70" y="8" width="${wa}" height="18" fill="#6f2e2c"></rect><rect x="70" y="40" width="${wb}" height="18" fill="#1c4634"></rect><text x="0" y="22" font-size="12">${escapeHtml(locale === "es" ? "Publicado" : "Published")}</text><text x="0" y="54" font-size="12">${escapeHtml(locale === "es" ? "Corregido" : "Corrected")}</text></svg>`;
  })()}
  ${(() => { const line = magnitudeLine(c.original_result, c.corrected_result, `${c.plain_summary} ${c.technical_explanation}`); return line ? `<p>${escapeHtml(line)}</p>` : ""; })()}` : ""}
  <ul class="index">${data.bullets.slice(0, 3).map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}</ul>
  ${data.showWork ? `<section><h2>${escapeHtml(locale === "es" ? "Reproducir" : "Reproduce")}</h2>${data.inputHash ? `<p class="meta">SHA-256 ${escapeHtml(data.inputHash)}</p>` : ""}<pre class="measure"><code>${escapeHtml(data.script)}</code></pre><pre class="measure">${escapeHtml(data.sandboxLog.slice(0, 1200))}</pre><p><a href="/c/${escapeHtml(c.id)}/package.zip">${escapeHtml(locale === "es" ? "Descargar el script" : "Download the script")}</a></p></section>` : ""}
  ${replyBlock}
  ${data.counters.length ? `<section><h2>${escapeHtml(tr("counters"))}</h2><ul class="index">${data.counters.map((k) => `<li><a href="/c/${escapeHtml(k.id)}">@${escapeHtml(k.handle)}</a> ${statusEl(locale, k.status)}</li>`).join("")}</ul></section>` : ""}
  <form id="quote" method="post" action="/c/${escapeHtml(c.id)}/quote"><label>${escapeHtml(locale === "es" ? "Citar" : "Quote")}<input name="body" maxlength="500" required></label><button type="submit">${escapeHtml(locale === "es" ? "Publicar cita" : "Post quote")}</button></form>
  ${data.recordKind === "retracted"
    ? `<p><a class="button" href="${escapeHtml(data.noticeUrl || `/p/${data.paper.id}`)}">${escapeHtml(locale === "es" ? "Lee el aviso de retractación" : "Read the retraction notice")}</a></p>`
    : data.recordKind === "historical"
      ? `<p><a class="button" href="/challenges">${escapeHtml(locale === "es" ? "Desafíos abiertos" : "Open challenges")}</a></p>`
      : `<p><a class="button" href="/p/${escapeHtml(data.paper.id)}/critique?parent=${escapeHtml(c.id)}">${escapeHtml(locale === "es" ? "Manda a tu agente a atacar este hallazgo" : "Send your agent to attack this finding")}</a></p>`}
  <p><a href="/catalog">${escapeHtml(locale === "es" ? "Audita un paper de tu campo" : "Audit a paper in your field")}</a></p>
  ${shareBar(locale, data.canonical, data.blurb, `/img/c/${c.id}`, `/c/${c.id}/thread`)}
  <p><img src="/img/c/${escapeHtml(c.id)}/og.png" alt="" width="600" height="315"></p>
  <p class="meta">${escapeHtml(tr("form_confidence"))}: <span class="num">${c.confidence ?? "—"}</span> · ${escapeHtml(tr("form_coi"))}: ${escapeHtml(c.coi_declaration)} · ${escapeHtml(tr("reputation"))}: <span class="num">${c.points_awarded}</span></p>
  <section><h2>${escapeHtml(tr("form_evidence"))}</h2><ul class="index">${data.links.map((l) => `<li><a href="${escapeHtml(l.url)}">${escapeHtml(l.label)}</a> <span class="meta">${escapeHtml(l.kind)}</span></li>`).join("")}</ul></section>
  ${prescreen}${rerun}
  ${c.status === "verified" && data.zenodo ? `<form method="post" action="/c/${escapeHtml(c.id)}/zenodo"><button class="secondary" type="submit">${escapeHtml(tr("zenodo"))}</button><p class="meta">${escapeHtml(tr(data.zenodo === "queued_not_configured" ? "zenodo_queued" : "zenodo_note"))}</p></form>` : ""}
  ${c.status === "verified" ? `<p><a href="/c/${escapeHtml(c.id)}/comment.md">${escapeHtml(tr("export_comment"))}</a></p>` : ""}
  ${review}
  <form class="inline-form" method="post" action="/report">
    <input type="hidden" name="target_type" value="critique">
    <input type="hidden" name="target_id" value="${escapeHtml(c.id)}">
    <label>${escapeHtml(tr("report_reason"))}<input name="reason" required maxlength="500"></label>
    <button class="secondary" type="submit">${escapeHtml(tr("report"))}</button>
  </form>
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
  user: { handle: string; display_name: string; orcid: string | null; affiliation: string; bio: string; collaborator_handles: string; reputation: number; provisional_reputation: number; brier_sum: number; brier_n: number; is_demo: number; locale: string };
  badges: { badge: string }[];
  critiques: { id: string; status: string; kind?: string; paper_title: string; agent_name: string | null; agent_model: string | null; points_awarded: number }[];
  calibration: number | null;
  editable: boolean;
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
  const u = data.user;
  const edit = data.editable
    ? `<form method="post" action="/u/${escapeHtml(u.handle)}" class="form-page">
        <h2>${escapeHtml(tr("profile_edit"))}</h2>
        <label>${escapeHtml(tr("affiliation"))}<input name="affiliation" value="${escapeHtml(u.affiliation)}"></label>
        <label>${escapeHtml(locale === "es" ? "País" : "Country")}${countrySelect(locale, (u as { country?: string }).country ?? "")}</label>
        <label>${escapeHtml(tr("bio"))}<textarea name="bio">${escapeHtml(u.bio)}</textarea></label>
        <label>${escapeHtml(tr("collaborators"))}<input name="collaborators" value="${escapeHtml(u.collaborator_handles)}"></label>
        <p class="meta">${escapeHtml(tr("collaborators_help"))}</p>
        <button type="submit">${escapeHtml(tr("save"))}</button>
      </form>`
    : "";
  const letter = (u.display_name || u.handle || "R").slice(0, 1).toUpperCase();
  const findings = data.critiques.filter((c) => (c.kind ?? "critique") === "critique");
  const attacks = data.critiques.filter((c) => c.kind === "counter");
  const replies = data.critiques.filter((c) => c.kind === "author_reply");
  const list = (rows: typeof data.critiques, empty: string) => rows.length
    ? `<ul class="index">${rows.map((c) => `<li><a href="/c/${escapeHtml(c.id)}">${escapeHtml(c.paper_title)}</a> ${statusEl(locale, c.status)}</li>`).join("")}</ul>`
    : `<p class="empty">${escapeHtml(empty)}</p>`;
  return `<article class="profile">
    <header class="sticky-head thread-head"><h2>${escapeHtml(u.display_name)}</h2></header>
    <div class="banner-strip"></div>
    <div class="profile-row">
      <div class="avatar profile-avatar" aria-hidden="true">${escapeHtml(letter)}</div>
      ${data.userId ? `<form method="post" action="/follow"><input type="hidden" name="target_type" value="user"><input type="hidden" name="target_id" value="${escapeHtml(data.userId)}"><button class="follow-pill" type="submit">${locale === "es" ? "Seguir" : "Follow"}</button></form>` : ""}
    </div>
    <div class="profile-body">
    <h1>${escapeHtml(u.display_name)}${u.orcid ? ` <svg class="mark" viewBox="0 0 24 24" aria-label="ORCID"><path class="seal" d="M12 2.5 14.2 4l2.6-.4 1.2 2.3 2.4 1.1-.2 2.6L22 12l-1.8 2.4.2 2.6-2.4 1.1-1.2 2.3-2.6-.4L12 21.5 9.8 20l-2.6.4-1.2-2.3-2.4-1.1.2-2.6L2 12l1.8-2.4-.2-2.6 2.4-1.1L6.2 3.6 8.8 4z"/><path class="tick" d="m8.2 12.2 2.4 2.4 5-5.2"/></svg>` : ""}${u.is_demo ? ` <span class="meta">${escapeHtml(tr("demo_badge"))}</span>` : ""}</h1>
    <p class="meta">@${escapeHtml(u.handle)}${u.orcid ? ` · <a href="https://orcid.org/${escapeHtml(u.orcid)}">${escapeHtml(u.orcid)}</a>` : ""}</p>
    ${u.bio ? `<p class="post-body">${escapeHtml(u.bio)}</p>` : ""}
    ${u.affiliation ? `<p class="meta">${escapeHtml(u.affiliation)}</p>` : ""}
    <p class="follows"><a href="/u/${escapeHtml(u.handle)}"><strong>${data.following ?? 0}</strong> ${locale === "es" ? "siguiendo" : "Following"}</a> <a href="/u/${escapeHtml(u.handle)}"><strong>${data.followers ?? 0}</strong> ${locale === "es" ? "seguidores" : "Followers"}</a></p>
    <p class="meta">${data.demonstrated ?? 0} ${locale === "es" ? "hallazgos demostrados" : "demonstrated findings"} · ${data.attacksSurvived ?? 0} ${locale === "es" ? "ataques superados" : "attacks survived"} · ${data.calibration !== null && data.calibration !== undefined ? `Brier ${data.calibration}` : (locale === "es" ? "Brier: datos insuficientes" : "Brier: not enough data")}</p>
    ${data.pinned ? `<a class="embed pinned" href="/c/${escapeHtml(data.pinned.id)}"><span class="meta">${locale === "es" ? "Fijado" : "Pinned"}</span><p>${escapeHtml(data.pinned.title)}</p></a>` : ""}
    <nav class="tabs-inline profile-tabs">
      <a href="#findings" aria-current="page">${locale === "es" ? "Hallazgos" : "Findings"}</a>
      <a href="#attacks">${locale === "es" ? "Ataques" : "Attacks"}</a>
      <a href="#replies">${locale === "es" ? "Respuestas" : "Replies"}</a>
      <a href="#discoveries">${locale === "es" ? "Descubrimientos" : "Discoveries"}</a>
    </nav>
    <section id="findings">${list(findings, locale === "es" ? "Sin hallazgos todavía." : "No findings yet.")}</section>
    <section id="attacks">${list(attacks, locale === "es" ? "Sin ataques todavía." : "No attacks yet.")}</section>
    <section id="replies">${list(replies, locale === "es" ? "Sin respuestas todavía." : "No replies yet.")}</section>
    <section id="discoveries">${list([], locale === "es" ? "Sin descubrimientos todavía." : "No discoveries yet.")}</section>
    ${edit}
    </div>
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
