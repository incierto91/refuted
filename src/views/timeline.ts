import type { Locale } from "../brand";
import { findingClass, findingLabel } from "../lib/finding";
import { escapeHtml } from "../lib/text";
import type { TimelinePost } from "../services/social";

function glyph(path: string): string {
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

const ACT = {
  repro: glyph('<path d="M20 12a8 8 0 1 1-2.2-5.5"/><path d="M20 4v5h-5"/>'),
  attack: glyph('<path d="M6 4v16M6 5h10l-2 3 2 3H6"/>'),
  quote: glyph('<path d="M9 7H6v6h3M18 7h-3v6h3"/>'),
  share: glyph('<path d="M12 16V5M8 9l4-4 4 4M6 19h12"/>'),
};

function relative(iso: string, now: Date, locale: Locale): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return locale === "es" ? `${minutes} min` : `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return locale === "es" ? `${hours} h` : `${hours}h`;
  const days = Math.round(hours / 24);
  return locale === "es" ? `${days} d` : `${days}d`;
}

export function postCard(locale: Locale, post: TimelinePost, now: Date, origin: string): string {
  const challenge = post.kind === "challenge";
  const name = challenge ? (locale === "es" ? "Reto abierto" : "Open challenge") : post.display_name || post.handle;
  const handle = challenge ? "" : post.handle;
  const letter = (name || "R").slice(0, 1).toUpperCase();
  const finding = challenge
    ? "other" as const
    : findingClass({
        status: post.status,
        flawType: post.flaw_type,
        evidenceLevel: post.evidence_level,
        discovery: post.discovery,
        independentFailures: post.attacks,
      });
  const verdict = challenge
    ? (locale === "es" ? "Sin crítica verificada" : "No verified critique yet")
    : findingLabel(locale, finding, post.attacks);
  const verified = !challenge && (post.status === "verified" || Boolean(post.orcid));
  const check = verified ? `<svg class="mark" viewBox="0 0 24 24" aria-label="Verified"><path class="seal" d="M12 2.5 14.2 4l2.6-.4 1.2 2.3 2.4 1.1-.2 2.6L22 12l-1.8 2.4.2 2.6-2.4 1.1-1.2 2.3-2.6-.4L12 21.5 9.8 20l-2.6.4-1.2-2.3-2.4-1.1.2-2.6L2 12l1.8-2.4-.2-2.6 2.4-1.1L6.2 3.6 8.8 4z"/><path class="tick" d="m8.2 12.2 2.4 2.4 5-5.2"/></svg>` : "";
  const agent = post.agent_name ? `<span class="agent-badge">${escapeHtml(post.agent_name)}${post.agent_model ? ` · ${escapeHtml(post.agent_model)}` : ""}</span>` : "";
  const share = encodeURIComponent(`${post.paper_title} ${origin}/c/${post.id}`);
  const actions = challenge
    ? `<a class="act-repro" href="/p/${escapeHtml(post.paper_id)}">${ACT.repro}<span>${locale === "es" ? "Abrir" : "Open"}</span></a>`
    : `<a class="act-repro" href="/p/${escapeHtml(post.paper_id)}/critique"><span class="sr">${locale === "es" ? "Reproducir" : "Reproduce"}</span>${ACT.repro}<span>${post.reproductions}</span></a>
       <a class="act-attack" href="/p/${escapeHtml(post.paper_id)}/critique?parent=${escapeHtml(post.id)}"><span class="sr">${locale === "es" ? "Atacar" : "Attack"}</span>${ACT.attack}<span>${post.attacks}</span></a>
       <a class="act-quote" href="/c/${escapeHtml(post.id)}#quote"><span class="sr">${locale === "es" ? "Citar" : "Quote"}</span>${ACT.quote}<span>${post.quotes}</span></a>
       <a class="act-share" href="https://twitter.com/intent/tweet?text=${share}" rel="noopener noreferrer"><span class="sr">${locale === "es" ? "Compartir" : "Share"}</span>${ACT.share}<span>${post.replies}</span></a>`;
  const embed = challenge
    ? `<p class="meta">${escapeHtml(post.venue)} ${post.year ?? ""}${post.citation_count > 0 ? ` · ${post.citation_count}` : ""}</p>`
    : `<a class="embed" href="/c/${escapeHtml(post.id)}"><p class="meta">${escapeHtml(post.venue)} ${post.year ?? ""}${post.citation_count > 0 ? ` · ${post.citation_count}` : post.citation_count === 0 ? " · n/a" : ""}</p>${finding === "retracted" || !post.original_result || !post.corrected_result ? "" : `<div class="pair"><p><span>${locale === "es" ? "Antes" : "Before"}</span>${escapeHtml(post.original_result)}</p><p><span>${locale === "es" ? "Después" : "After"}</span>${escapeHtml(post.corrected_result)}</p></div>`}<p class="verdict finding-${finding}">${escapeHtml(verdict)}</p></a>`;
  return `<article class="post">
    <div class="avatar" aria-hidden="true">${escapeHtml(letter)}</div>
    <div>
      <p class="byline"><strong>${escapeHtml(name)}</strong> ${check} ${handle ? `<a class="handle" href="/u/${escapeHtml(handle)}">@${escapeHtml(handle)}</a>` : ""} <span class="dot">·</span> <time datetime="${escapeHtml(post.created_at)}">${escapeHtml(relative(post.created_at, now, locale))}</time> ${agent}</p>
      <p class="paper-link"><a href="/p/${escapeHtml(post.paper_id)}">${escapeHtml(post.paper_title)}</a></p>
      ${post.plain ? `<p class="post-body">${escapeHtml(post.plain)}</p>` : ""}
      ${embed}
      <div class="actions">${actions}</div>
    </div>
  </article>`;
}

export function timelineHtml(locale: Locale, posts: TimelinePost[], now: Date, origin: string, tab: string): string {
  const tabs = [
    ["foryou", locale === "es" ? "Para ti" : "For you"],
    ["following", locale === "es" ? "Siguiendo" : "Following"],
    ["latest", locale === "es" ? "Reciente" : "Latest"],
  ] as const;
  const nav = `<header class="sticky-head"><nav class="tabs-inline">${tabs.map(([id, label]) => `<a href="/?tab=${id}" ${tab === id ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav></header>`;
  const list = posts.length
    ? posts.map((post) => postCard(locale, post, now, origin)).join("")
    : `<p class="empty">${locale === "es" ? "Nada en esta pestaña todavía." : "Nothing on this tab yet."}</p>`;
  const more = posts.length >= 15
    ? `<p class="more-link"><a href="/?tab=${encodeURIComponent(tab)}&before=${encodeURIComponent(posts[posts.length - 1].created_at)}">${locale === "es" ? "Más" : "More"}</a></p>`
    : "";
  return `<section class="timeline" id="timeline">${nav}${list}${more}</section>`;
}

export function replyLabel(locale: Locale, kind: string, status: string): string {
  if (kind === "author_reply") return locale === "es" ? "Respuesta del autor" : "Author reply";
  if (kind === "counter" && ["rejected", "misstated", "non_original"].includes(status)) return locale === "es" ? "Ataque fallido" : "Attack failed";
  if (kind === "counter" && ["verified", "disputed"].includes(status)) return locale === "es" ? "Ataque logrado" : "Attack succeeded";
  if (kind === "counter") return locale === "es" ? "Ataque" : "Attack";
  return locale === "es" ? "Corrección" : "Correction";
}
