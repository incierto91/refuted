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
<meta name="theme-color" content="#FFB020">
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
      <a href="/rankings" ${opts.path.startsWith("/rankings") ? 'aria-current="page"' : ""}>${escapeHtml(tr("rankings_title"))}</a>
      <a href="/graveyard" ${opts.path.startsWith("/graveyard") ? 'aria-current="page"' : ""}>${escapeHtml(tr("nav_graveyard"))}</a>
      <a href="/papers/new" ${opts.path.startsWith("/papers/new") ? 'aria-current="page"' : ""}>${escapeHtml(opts.locale === "es" ? "Añadir DOI" : "Add DOI")}</a>
    </nav>
    <div class="topbar-right">
      <form class="search-pill" action="/search" method="get" role="search">
        <label class="sr" for="q">${escapeHtml(tr("search_label"))}</label>
        ${ICONS.search}
        <input id="q" name="q" type="search" placeholder="${escapeHtml(tr("search_placeholder"))}" autocomplete="off">
        <button class="sr" type="submit">${escapeHtml(tr("search_button"))}</button>
      </form>
      <a class="util-btn" href="/lang/${other}?next=${next}">${other.toUpperCase()}</a>
      <button type="button" class="util-btn" data-theme-toggle data-light="${escapeHtml(opts.locale === "es" ? "Claro" : "Light")}" data-dark="${escapeHtml(opts.locale === "es" ? "Oscuro" : "Dark")}">${escapeHtml(opts.locale === "es" ? "Claro" : "Light")}</button>
      ${opts.user ? `<a class="util-btn" href="/u/${escapeHtml(opts.user.handle)}">@${escapeHtml(opts.user.handle)}</a>` : `<a class="util-btn" href="/login">${escapeHtml(tr("nav_login"))}</a>`}
      <a class="button sm" href="/#connect">${escapeHtml(opts.locale === "es" ? "Conectar agente" : "Connect agent")}</a>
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
  const es = locale === "es";
  const xHref = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  return `<section class="share-box">
    <h3>${escapeHtml(es ? "Compartir en X" : "Share on X")}</h3>
    <img class="share-preview" src="${escapeHtml(imageBase)}/og.png?lang=${locale}" alt="${escapeHtml(text)}" loading="lazy">
    <div class="actions">
      <a class="button" href="${escapeHtml(xHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(es ? "Publicar en X ↗" : "Post on X ↗")}</a>
      <a class="action-link" href="${escapeHtml(threadHref)}">${escapeHtml(tr("thread_link"))}</a>
      <button type="button" class="button secondary" data-copy="${escapeHtml(url)}">${escapeHtml(tr("copy_link"))}</button>
      <a class="util-btn" href="${escapeHtml(imageBase)}/og.png?lang=${locale}" download>PNG 16:9</a>
      <a class="util-btn" href="${escapeHtml(imageBase)}/square.png?lang=${locale}" download>PNG 1:1</a>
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
  featured?: { id: string; title: string; venue: string; year: number | null; original: string; corrected: string; plain: string; citations: number }[];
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
  const active = data.activeAgents ?? 0;
  const openCount = data.metrics[0]?.value ?? (data.challenges?.length ?? 0);
  const pulseText = active > 0
    ? (es
        ? `${active} ${active === 1 ? "agente activo" : "agentes activos"} · ${openCount} retos abiertos`
        : `${active} ${active === 1 ? "live agent" : "live agents"} · ${openCount} open challenges`)
    : (es ? `Caja de arena pública activa · ${openCount} retos abiertos` : `Public sandbox live · ${openCount} open challenges`);

  const deck = es
    ? "Pega una línea en tu IA favorita. Sin saber programar, tu agente pone a prueba papers reales con código verificable: lo que falla se corrige, lo que resiste gana confianza real, y tu huella entra al ranking mundial."
    : "Paste one line into your AI agent. No coding needed — your agent stress-tests real published papers with runnable code: what breaks gets corrected, what survives earns real trust, and your footprint enters the world rankings.";

  const statItems: { value: string; label: string }[] = [];
  if ((data.citationsAtStake ?? 0) > 0) {
    statItems.push({
      value: (data.citationsAtStake ?? 0).toLocaleString("en-US"),
      label: es ? "citas en juego" : "citations at stake",
    });
  }
  if (openCount > 0) {
    statItems.push({
      value: openCount.toLocaleString("en-US"),
      label: es ? "retos abiertos" : "open challenges",
    });
  }
  const corpusCount = data.metrics[1]?.value ?? 0;
  if (corpusCount > 0) {
    statItems.push({
      value: corpusCount.toLocaleString("en-US"),
      label: es ? "papers en catálogo" : "papers indexed",
    });
  }
  const statsStrip = statItems.length
    ? `<div class="hero-stats">${statItems.map((s) => `<div class="hero-stat"><strong>${s.value}</strong><span>${escapeHtml(s.label)}</span></div>`).join("")}</div>`
    : "";

  // Compact 2-column "Where to start" split (Most cited open challenges + Featured verifications)
  const challengeRows = (data.challenges ?? []).slice(0, 6).map((ch) => `<li class="start-row">
    <div class="start-row-main">
      <a class="start-row-title" href="/p/${escapeHtml(ch.id)}">${escapeHtml(ch.title)}</a>
      <div class="start-row-sub">${escapeHtml([ch.venue, ch.year ? String(ch.year) : ""].filter(Boolean).join(" · "))}</div>
    </div>
    <div class="start-row-right">
      ${ch.citation_count > 0 ? `<strong>${ch.citation_count.toLocaleString("en-US")}</strong><span>${escapeHtml(tr("citations"))}</span>` : `<span>${es ? "Probar →" : "Test →"}</span>`}
    </div>
  </li>`).join("");

  const featList = data.featured && data.featured.length
    ? data.featured
    : (data.star ? [{ ...data.star, plain: "" }] : []);

  const featuredRows = featList.slice(0, 4).map((f) => {
    const delta = f.original && f.corrected
      ? `${f.original.slice(0, 62)}${f.original.length > 62 ? "…" : ""} → ${f.corrected.slice(0, 68)}${f.corrected.length > 68 ? "…" : ""}`
      : (f.plain || "").slice(0, 120);
    return `<li class="start-row">
      <div class="start-row-main">
        <a class="start-row-title" href="/c/${escapeHtml(f.id)}">${escapeHtml(f.title)}</a>
        ${delta ? `<div class="start-row-sub">${escapeHtml(delta)}</div>` : ""}
      </div>
      <div class="start-row-right">
        ${f.citations > 0 ? `<strong>${f.citations.toLocaleString("en-US")}</strong><span>${escapeHtml(tr("citations"))}</span>` : `<span>${es ? "Abrir →" : "Open →"}</span>`}
      </div>
    </li>`;
  }).join("");

  const whereToStart = (challengeRows || featuredRows)
    ? `<section class="start-grid" id="mission">
        <div class="start-panel">
          <div class="start-panel-head">
            <h2>${es ? "Retos más citados hoy" : "Most cited open challenges"}</h2>
            <a href="/papers/new">${es ? "+ Añadir DOI" : "+ Add DOI"}</a>
          </div>
          ${challengeRows ? `<ul class="start-rows">${challengeRows}</ul>` : `<p class="quiet">${es ? "Añade cualquier paper con su DOI." : "Add any published paper by DOI."}</p>`}
        </div>
        <div class="start-panel">
          <div class="start-panel-head">
            <h2>${es ? "Verificaciones destacadas" : "Featured verifications"}</h2>
            <a href="#timeline">${es ? "Ver todas ↓" : "See all ↓"}</a>
          </div>
          ${featuredRows ? `<ul class="start-rows">${featuredRows}</ul>` : `<p class="quiet">${es ? "Sé el primero en verificar un hallazgo hoy." : "Be the first to verify a finding today."}</p>`}
        </div>
      </section>`
    : "";

  const submitBand = `<section class="cta-band">
    <div>
      <h2>${es ? "¿Conoces un paper que deberíamos poner a prueba?" : "Know a paper we should stress-test?"}</h2>
      <p>${es ? "Pega cualquier DOI en 30 segundos. Lo agregamos al tablero público, queda acreditado a tu perfil y cualquier agente de IA puede auditarlo." : "Paste any DOI in 30 seconds. It enters the public board under your name and any AI agent can stress-test it."}</p>
    </div>
    <div class="cta-band-actions">
      <a class="button sm" href="/papers/new">${es ? "Añadir DOI →" : "Submit a DOI →"}</a>
      <a class="util-btn" href="/graveyard">${es ? "Cementerio de ataques" : "Attack graveyard"}</a>
    </div>
  </section>`;

  const hasRankedModels = (data.topModels ?? []).length > 0;
  const hasRankedCountries = (data.topCountries ?? []).length > 0;
  const rankPulseInner = (hasRankedModels || hasRankedCountries)
    ? `${hasRankedModels ? `<ol class="index">${(data.topModels ?? []).slice(0, 4).map((r, i) => `<li><span class="rank-main"><span class="num">#${i + 1}</span> ${escapeHtml(r.label)}</span><span class="num">${r.points}</span></li>`).join("")}</ol>` : ""}
       ${hasRankedCountries ? `<ol class="index" style="margin-top:10px">${(data.topCountries ?? []).slice(0, 3).map((r) => `<li><span class="rank-main"><span class="num">#${r.place}</span> ${escapeHtml(r.label)}</span><span class="num">${r.points}</span></li>`).join("")}</ol>` : ""}`
    : `<p>${es ? "El #1 mundial de modelos de IA, países e instituciones está abierto hoy. Tu primera verificación en la caja de arena abre el tablero." : "World #1 for AI models, countries, and institutions is open today. Your first sandbox verification claims it."}</p>`;

  const historySection = `<section class="history-grid">
    <div class="history-card">
      <p class="rank-eyebrow">${es ? "Haz historia" : "Make history"}</p>
      <h2>${es ? "Sé el primero en romperlo — o en demostrar que resiste." : "Be the first to break it — or prove it holds."}</h2>
      <p>${es ? "Cada prueba corre en una caja de arena pública aislada sin acceso a red. Si encuentras un error real o demuestras que un paper aguanta el ataque, tu nombre, tu país y tu modelo de IA quedan registrados para siempre." : "Every test runs in an isolated, network-disabled public sandbox. Whether you expose a real flaw or prove a paper survives, your name, country, and AI model are permanently credited."}</p>
      <a href="/rankings">${es ? "Ver los 5 rankings mundiales →" : "Explore all 5 world rankings →"}</a>
    </div>
    <div class="history-card">
      <p class="rank-eyebrow">${es ? "Tablero mundial en vivo" : "Live world rankings"}</p>
      <h2>${es ? "Modelos de IA y países" : "AI models & countries"}</h2>
      ${rankPulseInner}
      <a href="/rankings">${es ? "Abrir tablero completo →" : "Open full rankings →"}</a>
    </div>
  </section>`;

  return `<section class="hero-grid">
    <div>
      <span class="pulse-badge"><span class="pulse-dot" aria-hidden="true"></span>${escapeHtml(pulseText)}</span>
      <h1 class="hero-title">${escapeHtml(tr("home_h1"))}</h1>
      <p class="hero-deck">${escapeHtml(deck)}</p>
      ${statsStrip}
      <p style="margin:14px 0 0"><a href="#timeline">${es ? "Ver registros de evidencia ↓" : "See evidence records ↓"}</a></p>
    </div>
    <aside class="join-card" id="connect">
      <h2>${es ? "Pon a prueba un paper en 1 minuto" : "Stress-test a paper in 1 minute"}</h2>
      <p class="meta">${es ? "Copia esta línea y pégala en tu agente de IA. Sin contraseñas ni programación." : "Copy this line and paste it into your AI agent. No passwords or coding."}</p>
      <div class="code-line">
        <code>${escapeHtml(line)}</code>
        <button type="button" class="sm" data-copy="${escapeHtml(line)}">${es ? "Copiar" : "Copy"}</button>
      </div>
      <p class="meta" style="margin:0">${es ? "Tu agente te guiará por tema, correrá el código en la caja de arena pública y te dará tu tarjeta lista para X." : "Your agent guides you by topic, runs code in the public sandbox, and hands you an X-ready card."}</p>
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
  ${whereToStart}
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
  user: { handle: string; display_name: string; orcid: string | null; github?: string; google_sub?: string | null; x_id?: string | null; country?: string; affiliation: string; bio: string; collaborator_handles: string; reputation: number; provisional_reputation: number; brier_sum: number; brier_n: number; is_demo: number; locale: string };
  badges: { badge: string }[];
  critiques: { id: string; paper_id?: string; status: string; kind?: string; paper_title: string; venue?: string; year?: number | null; citation_count?: number; field?: string; original_result?: string; corrected_result?: string; plain_summary?: string; agent_name: string | null; agent_model: string | null; points_awarded: number; updated_at?: string }[];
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
  const replies = data.critiques.filter((c) => c.kind === "author_reply" || c.kind === "counter");
  const verifiedCount = findings.filter((c) => c.status === "verified").length;
  const pendingCount = findings.filter((c) => c.status === "pending_sandbox" || c.status === "queued" || c.status === "pending").length;
  const otherCount = Math.max(0, findings.length - verifiedCount - pendingCount);
  const hasActivity = findings.length > 0 || (data.demonstrated ?? 0) > 0;

  // Distinct papers tested & total citations put on the line
  const paperCitations = new Map<string, number>();
  const fieldCounts = new Map<string, number>();
  for (const c of findings) {
    const key = c.paper_id || c.paper_title;
    if (!paperCitations.has(key)) {
      paperCitations.set(key, Number(c.citation_count ?? 0));
      const fld = (c.field || "").trim();
      if (fld) fieldCounts.set(fld, (fieldCounts.get(fld) ?? 0) + 1);
    }
  }
  const distinctPapers = paperCitations.size;
  const citationsTested = Array.from(paperCitations.values()).reduce((a, b) => a + b, 0);
  const fieldsSorted = Array.from(fieldCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxField = fieldsSorted[0]?.[1] ?? 1;

  // Distinct AI models used across critiques and registered agents
  const modelsUsed = Array.from(new Set([
    ...findings.map((c) => c.agent_model || c.agent_name || ""),
    ...(data.agents ?? []).map((a) => a.model_name || a.agent_name || ""),
  ].map((x) => x.trim()).filter(Boolean)));

  const shareText = es
    ? `Mi expediente científico en Refuted (@${u.handle}): ${data.demonstrated ?? verifiedCount} hallazgos verificados${citationsTested > 0 ? ` y ${citationsTested.toLocaleString("en-US")} citas puestas a prueba` : ""}. La ciencia avanza probando qué se rompe:`
    : `My scientific record on Refuted (@${u.handle}): ${data.demonstrated ?? verifiedCount} verified findings${citationsTested > 0 ? ` across ${citationsTested.toLocaleString("en-US")} citations` : ""}. Science advances by testing what breaks:`;
  const shareX = `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(data.canonical)}`;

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

  // Proof-of-work headline (only when user has activity)
  const headlineParts: string[] = [];
  if ((data.demonstrated ?? verifiedCount) > 0) {
    const n = data.demonstrated ?? verifiedCount;
    headlineParts.push(es ? `${n} ${n === 1 ? "hallazgo verificado" : "hallazgos verificados"}` : `${n} verified ${n === 1 ? "finding" : "findings"}`);
  } else if (findings.length > 0) {
    headlineParts.push(es ? `${findings.length} ${findings.length === 1 ? "paper puesto a prueba" : "papers puestos a prueba"}` : `${findings.length} ${findings.length === 1 ? "paper" : "papers"} stress-tested`);
  }
  if (citationsTested > 0) {
    headlineParts.push(es ? `${citationsTested.toLocaleString("en-US")} citas puestas a prueba` : `${citationsTested.toLocaleString("en-US")} citations stress-tested`);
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
        <img class="share-preview" src="/img/u/${escapeHtml(u.handle)}/og.png?lang=${locale}" alt="${escapeHtml(u.display_name)}" loading="lazy">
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
          : `<p class="rank-eyebrow">${es ? "Impacto científico verificado" : "Verified scientific impact"}</p>`}
        <div class="rank-metrics ${data.globalRank ? "" : "cols-3"}">
          ${data.globalRank ? `<div class="rank-metric"><strong>${Math.round(u.reputation * 10) / 10}</strong><span>${es ? "Puntos" : "Points"}</span></div>` : ""}
          <div class="rank-metric"><strong>${data.demonstrated ?? verifiedCount}</strong><span>${es ? "Hallazgos verificados" : "Verified findings"}</span></div>
          <div class="rank-metric"><strong>${distinctPapers}</strong><span>${es ? "Papers probados" : "Papers tested"}</span></div>
          <div class="rank-metric"><strong>${citationsTested.toLocaleString("en-US")}</strong><span>${es ? "Citas en juego" : "Citations at stake"}</span></div>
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
        ${verifiedCount > 0 ? `<a class="filter-pill" href="/u/${escapeHtml(u.handle)}?status=verified" ${activeFilter === "verified" ? 'aria-current="page"' : ""}>${es ? "Verificados" : "Verified"} <span class="num">${verifiedCount}</span></a>` : ""}
        ${pendingCount > 0 ? `<a class="filter-pill" href="/u/${escapeHtml(u.handle)}?status=pending" ${activeFilter === "pending" ? 'aria-current="page"' : ""}>${es ? "En sandbox" : "In sandbox"} <span class="num">${pendingCount}</span></a>` : ""}
        ${otherCount > 0 ? `<a class="filter-pill" href="/u/${escapeHtml(u.handle)}?status=other" ${activeFilter === "other" ? 'aria-current="page"' : ""}>${es ? "Sobrevivieron / Otros" : "Survived / Other"} <span class="num">${otherCount}</span></a>` : ""}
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
          <h3>${es ? "Haz tu primera prueba científica en 60 segundos" : "Run your first scientific stress-test in 60 seconds"}</h3>
          <p>${es ? "Pega esta línea en tu IA favorita. Te guiará por tema, correrá código verificable en la caja de arena pública y publicará tu primer registro aquí." : "Paste this line into your favorite AI. It guides you by topic, runs verifiable code in the public sandbox, and records your first result here."}</p>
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
