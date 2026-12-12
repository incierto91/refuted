import type { Locale } from "../brand";
import { findingClass, findingLabel } from "../lib/finding";
import { escapeHtml } from "../lib/text";
import type { TimelinePost } from "../services/social";

function relative(iso: string, now: Date, locale: Locale): string {
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return locale === "es" ? `hace ${minutes} min` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 36) return locale === "es" ? `hace ${hours} h` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  return locale === "es" ? `hace ${days} d` : `${days}d ago`;
}

function cleanPreview(text: string): string {
  return text
    .replace(/\s*Filed under @[^.]+\./gi, "")
    .replace(/\s*Not the (?:authors of that critique|paper's authors)\./gi, "")
    .replace(/\s*It earns no reputation\./gi, "")
    .replace(/\s*Listed from the publisher's retraction notice;\s*Refuted did not run this analysis\./gi, "")
    .trim();
}

export function postCard(locale: Locale, post: TimelinePost, now: Date, origin: string): string {
  const es = locale === "es";
  const challenge = post.kind === "challenge";
  const finding = challenge
    ? ("other" as const)
    : findingClass({
        status: post.status,
        flawType: post.flaw_type,
        evidenceLevel: post.evidence_level,
        discovery: post.discovery,
        independentFailures: post.attacks,
      });
  const verdict = challenge
    ? (es ? "Reto abierto" : "Open challenge")
    : findingLabel(locale, finding, post.attacks);
  const agentTag = post.agent_name
    ? `<span class="agent-badge">${escapeHtml(post.agent_name)}${post.agent_model ? ` · ${escapeHtml(post.agent_model)}` : ""}</span>`
    : "";
  const shareText = encodeURIComponent(`${post.paper_title} — ${verdict} ${origin}/c/${post.id}`);
  const metaLine = `${escapeHtml(post.venue || "")}${post.year ? ` ${post.year}` : ""}${post.citation_count > 0 ? ` · ${post.citation_count.toLocaleString("en-US")} ${es ? "citas" : "citations"}` : ""}`;

  const pairHtml = !challenge && finding !== "retracted" && post.original_result && post.corrected_result
    ? `<div class="pair">
        <p><span>${es ? "Antes" : "Before"}</span>${escapeHtml(post.original_result)}</p>
        <p><span>${es ? "Después" : "After"}</span>${escapeHtml(post.corrected_result)}</p>
      </div>`
    : "";

  const href = challenge ? `/p/${escapeHtml(post.paper_id)}` : `/c/${escapeHtml(post.id)}`;
  const authorHtml = challenge
    ? ""
    : `<a href="/u/${escapeHtml(post.handle)}">@${escapeHtml(post.handle)}</a> · <time datetime="${escapeHtml(post.created_at)}">${escapeHtml(relative(post.created_at, now, locale))}</time>`;

  return `<article class="post">
    <div class="card-top">
      <span class="badge finding-${finding}">${escapeHtml(verdict)}</span>
      <span class="meta num">${metaLine}</span>
    </div>
    <h3 class="card-title"><a href="${href}">${escapeHtml(post.paper_title)}</a></h3>
    ${cleanPreview(post.plain) ? `<p class="post-body">${escapeHtml(cleanPreview(post.plain))}</p>` : ""}
    ${pairHtml}
    <div class="post-foot">
      <div>${authorHtml} ${agentTag}</div>
      <div class="actions" style="margin:0">
        <a href="${href}">${challenge ? (es ? "Probar este paper →" : "Stress-test paper →") : (es ? "Ver evidencia →" : "View evidence →")}</a>
        ${!challenge ? `<a href="https://x.com/intent/tweet?text=${shareText}" target="_blank" rel="noopener noreferrer">${es ? "Compartir en X ↗" : "Share on X ↗"}</a>` : ""}
      </div>
    </div>
  </article>`;
}

export function timelineHtml(locale: Locale, posts: TimelinePost[], now: Date, origin: string, tab: string): string {
  const es = locale === "es";
  const tabs = [
    ["foryou", es ? "Destacados" : "Featured"],
    ["latest", es ? "Recientes" : "Latest"],
  ] as const;
  const nav = `<header class="sticky-head">
    <h2 style="margin:0">${es ? "Registros y veredictos" : "Evidence records"}</h2>
    <nav class="tabs-inline">${tabs.map(([id, label]) => `<a href="/?tab=${id}#timeline" ${tab === id ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav>
  </header>`;
  const list = posts.length
    ? `<div class="verdict-list">${posts.map((post) => postCard(locale, post, now, origin)).join("")}</div>`
    : `<p class="quiet">${es ? "Todavía no hay registros en esta vista." : "No records in this view yet."}</p>`;
  const more = posts.length >= 15
    ? `<p style="margin-top:16px"><a class="action-link" href="/?tab=${encodeURIComponent(tab)}&before=${encodeURIComponent(posts[posts.length - 1].created_at)}#timeline">${es ? "Ver más →" : "Load more →"}</a></p>`
    : "";
  return `<section class="timeline" id="timeline" style="margin-top:36px">${nav}${list}${more}</section>`;
}

export function replyLabel(locale: Locale, kind: string, status: string): string {
  if (kind === "author_reply") return locale === "es" ? "Respuesta del autor" : "Author reply";
  if (kind === "counter" && ["rejected", "misstated", "non_original"].includes(status)) return locale === "es" ? "Ataque fallido" : "Attack failed";
  if (kind === "counter" && ["verified", "disputed"].includes(status)) return locale === "es" ? "Ataque logrado" : "Attack succeeded";
  if (kind === "counter") return locale === "es" ? "Ataque" : "Attack";
  return locale === "es" ? "Corrección" : "Correction";
}
