import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { agentJoinLine, brand, type Locale } from "./brand";
import { agentSpeech } from "./agent/speech";
import { findingClass, findingLabel, officialDatasetUrl } from "./lib/finding";
import { follow, notify, quotePost, timeline } from "./services/social";
import { replyLabel, timelineHtml } from "./views/timeline";
import { machineRejection, sandboxMetrics } from "./lib/rejection";
import { mcpResponse, mcpTools } from "./mcp/server";
import { sha256Hex } from "./lib/text";
import { AGENT_EXAMPLE, agentsDocument, claimsSchema, joinMarkdown, llmsText, mcpDescriptor, oneLine, openApi, packageSchema, robotsText, securityText, submissionSchema } from "./agent/protocol";
import type { Db } from "./db/index";
import { plainStatus, t } from "./i18n/index";
import { WORLD_FIELDS, type CrossrefClient, type OpenAlexClient, type OpenAlexWork } from "./lib/openalex";
import { isOpenAlexId, normalizeDoi, openAlexKey } from "./lib/text";
import type { ReproRunner } from "./lib/repro";
import { validatePackage } from "./lib/repro";
import {
  burstAnomaly,
  collusionRing,
  critiqueFingerprint,
  dailyRunQuota,
  needsHumanReview,
  runnerTier,
  scriptCacheKey,
  shardOf,
  stakeFor,
} from "./lib/scale";
import { openSession, sealSession } from "./lib/session";
import { escapeHtml, isoWeek, resolveLocale, safeHttpUrl, shortId, truncate, truncateSentence } from "./lib/text";
import { zipStore } from "./lib/zip";
import { oneLineFlaw } from "./lib/text";
import {
  awardBadges,
  calibrationOf,
  claimLease,
  createPaper,
  ensureDemoUsers,
  hitRate,
  journalCommentMarkdown,
  linkOrcid,
  logActivity,
  queueZenodo,
  reviewCritique,
  runDaily,
  saveCommentDraft,
  submitCritique,
  type CritiqueRow,
  type PaperRow,
  type UserRow,
} from "./services/domain";
import { approveDevice, issueKey, pollDevice, startDevice, userForToken } from "./services/device";
import { draftBody, effectCounts, groupedRanks, placePrediction, queueAuthorNotices, queueShareDraft, resolvePredictions, zenodoDeposit } from "./services/product";
import { attackDiscovery, submitDiscovery, type DiscoveryRow } from "./services/discoveries";
import { noveltyLabel } from "./lib/priorart";
import {
  connectBlock,
  countrySelect,
  critiqueForm,
  critiquePage,
  dashboardPage,
  errorBanner,
  heroHome,
  layout,
  notFoundPage,
  paperForm,
  paperPage,
  profilePage,
  explorePage,
  worldWorkPage,
  shareBar,
  simplePage,
  threadPage,
  type Viewer,
} from "./views/ui";
import { buildThread, shareBlurb } from "./lib/thread";
import { flawLabel, levelLabel, statusLabel } from "./i18n/index";
import { cardSize, cardSvg, type CardVariant } from "./share/card";
import { hashPassword, sha256Base64Url, verifyPassword } from "./lib/password";
import { mergeUserInto } from "./lib/merge-accounts";

export type AppEnv = {
  sessionSecret: string;
  allowDevLogin: boolean;
  baseUrl?: string;
  mailto: string;
  orcidClientId?: string;
  orcidClientSecret?: string;
  orcidRedirect?: string;
  orcidBase?: string;
  githubClientId?: string;
  githubClientSecret?: string;
  githubRedirect?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  googleRedirect?: string;
  xClientId?: string;
  xClientSecret?: string;
  xRedirect?: string;
  reviewSampleRate?: number;
  zenodoToken?: string;
  zenodoSandbox?: boolean;
  githubDispatchToken?: string;
  githubDispatchRepo?: string;
};

export type Deps = {
  db: Db;
  env: AppEnv;
  openalex: OpenAlexClient;
  crossref: CrossrefClient;
  runner: ReproRunner;
  renderPng: (svg: string, width: number) => Promise<Uint8Array> | Uint8Array;
  /** Worker serves the card as SVG. Node rasterizes PNG. */
  imageContentType?: string;
  now: () => Date;
};

const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

/** Hono's `/:param` pattern does not match a raw `/@handle` or `/%40handle` path. */
export function profileFromAtPath(requestUrl: string): string | null {
  const path = (requestUrl.replace(/^https?:\/\/[^/?#]+/i, "").split(/[?#]/)[0] || "/");
  let decoded = path;
  try { decoded = decodeURIComponent(path); } catch { decoded = path; }
  const source = path.startsWith("/@") ? path : decoded.startsWith("/@") ? decoded : "";
  if (!source.startsWith("/@")) return null;
  const handle = source.slice(2).split("/")[0] ?? "";
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(handle)) return null;
  return `/u/${handle}`;
}

function corsPath(pathname: string): boolean {
  return pathname === "/mcp" || pathname === "/openapi.json" || pathname.startsWith("/.well-known/") || pathname.startsWith("/api/v1/auth/");
}

export function createApp(deps: Deps) {
  const app = new Hono();
  const validateHits = new Map<string, number[]>();

  async function notifySandbox(critique: CritiqueRow) {
    if (critique.status !== "pending_sandbox") return;
    const token = deps.env.githubDispatchToken;
    if (!token) return;
    const repo = deps.env.githubDispatchRepo || "incierto91/refuted";
    try {
      await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          accept: "application/vnd.github+json",
          "content-type": "application/json",
          "user-agent": "refuted-worker",
          "x-github-api-version": "2022-11-28",
        },
        body: JSON.stringify({
          event_type: "new_submission",
          client_payload: { critique_id: critique.id, paper_id: critique.paper_id },
        }),
      });
    } catch {
      /* best-effort; 5-minute cron fallback picks up pending_sandbox */
    }
  }
  app.use("*", async (c, next) => {
    const requestUrl = c.req.raw?.url ?? c.req.url;
    const profile = profileFromAtPath(requestUrl);
    if (profile) return c.redirect(profile, 301);
    const pathname = new URL(c.req.url).pathname;
    const allowCors = corsPath(pathname);
    if (allowCors && c.req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": c.req.header("origin") || "*",
          "access-control-allow-headers": "authorization, content-type, accept",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          vary: "origin",
          "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
          "Content-Security-Policy": CSP,
          "X-Frame-Options": "DENY",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
        },
      });
    }
    await next();
    if (allowCors) {
      c.header("access-control-allow-origin", c.req.header("origin") || "*");
      c.header("access-control-allow-headers", "authorization, content-type, accept");
      c.header("access-control-allow-methods", "GET, POST, OPTIONS");
    }
    c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    c.header("Content-Security-Policy", CSP);
    c.header("X-Frame-Options", "DENY");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), interest-cohort=()");
  });
  const { db } = deps;

  function now() {
    return deps.now();
  }
  function origin(c: { req: { url: string } }) {
    return deps.env.baseUrl ?? brand.site;
  }
  function localeOf(c: { req: { url: string; header: (n: string) => string | undefined } }, user: UserRow | null): Locale {
    const url = new URL(c.req.url);
    return resolveLocale({
      query: url.searchParams.get("lang"),
      cookie: getCookie(c as never, "nl_locale"),
      acceptLanguage: user?.locale || c.req.header("accept-language"),
    });
  }
  async function current(c: { req: { header: (n: string) => string | undefined } }): Promise<UserRow | null> {
    const token = getCookie(c as never, "nl_session");
    if (!token) return null;
    const id = await openSession(token, deps.env.sessionSecret, Math.floor(now().getTime() / 1000));
    if (!id) return null;
    return (await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [id])) ?? null;
  }
  async function bearer(c: { req: { header: (n: string) => string | undefined } }): Promise<UserRow | Response> {
    const header = c.req.header("authorization") ?? "";
    const token = header.replace(/^Bearer\s+/i, "").trim();
    const user = token ? await userForToken(db, token, now()) : null;
    if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
    return user;
  }
  function viewer(user: UserRow | null): Viewer {
    if (!user) return null;
    return { handle: user.handle, display_name: user.display_name, is_demo: user.is_demo, role: user.role };
  }
  async function page(
    c: { req: { url: string; header: (n: string) => string | undefined } },
    user: UserRow | null,
    locale: Locale,
    opts: { title: string; description: string; body: string; image?: string; jsonLd?: unknown; rail?: string; status?: number },
  ) {
    const path = new URL(c.req.url).pathname + new URL(c.req.url).search;
    const canonical = `${origin(c)}${new URL(c.req.url).pathname}`;
    const html = layout({
      locale,
      title: opts.title,
      description: opts.description,
      canonical,
      image: opts.image,
      user: viewer(user),
      path,
      body: opts.body,
      rail: opts.rail,
      jsonLd: opts.jsonLd,
    });
    const personalized = Boolean(getCookie(c as never, "nl_session"));
    const headers: Record<string, string> = {
      "content-type": "text/html; charset=utf-8",
      "cache-control": personalized ? "private, no-store" : "public, max-age=30, must-revalidate",
      vary: "cookie, accept-language, accept",
    };
    return new Response(html, { status: opts.status ?? 200, headers });
  }
  function sameOrigin(c: { req: { url: string; header: (n: string) => string | undefined } }) {
    const header = c.req.header("origin");
    if (!header) return true;
    try {
      return new URL(header).host === new URL(c.req.url).host;
    } catch {
      return false;
    }
  }

  app.use("*", async (c, next) => {
    if (c.req.method !== "GET" && !c.req.path.startsWith("/api/") && !sameOrigin(c)) {
      return c.text("Cross-site request blocked.", 403);
    }
    await next();
  });

  async function speechFor(locale: Locale, critique: CritiqueRow, paper: PaperRow) {
    return agentSpeech(locale, {
      status: critique.status,
      title: paper.title,
      plain: critique.plain_summary,
      url: `${deps.env.baseUrl ?? ""}/c/${critique.id}`,
    });
  }

  async function publicCritique(locale: Locale, critique: CritiqueRow, base: string) {
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]);
    const speech = agentSpeech(locale, {
      status: critique.status,
      title: paper?.title ?? "",
      plain: critique.plain_summary,
      url: `${base}/c/${critique.id}`,
      historical: critique.discovery === "historical_record",
    });
    let run: { deferred?: boolean; original?: number; corrected?: number } | null = null;
    try {
      run = JSON.parse(critique.run_json || "null");
    } catch {
      run = null;
    }
    const sandbox = sandboxMetrics(run);
    const rejected = ["rejected", "misstated", "non_original"].includes(critique.status);
    return {
      id: critique.id,
      paper_id: critique.paper_id,
      parent_id: critique.parent_id,
      status: critique.status,
      plain_status: plainStatus(locale, critique.status),
      rejection_reason: critique.rejection_reason,
      ...(rejected
        ? machineRejection({
            reason: critique.rejection_reason || critique.status,
            expected: null,
            got: sandbox,
          })
        : {}),
      sandbox,
      human_review_required: Boolean(critique.human_review_required),
      ...speech,
      say_to_human: speech.say_to_human,
    };
  }

  async function replicationBundle(idOrDoi: string) {
    const paper = await db.get<PaperRow>(
      "SELECT * FROM papers WHERE id = ? OR lower(doi) = lower(?)",
      [idOrDoi, idOrDoi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")],
    );
    if (!paper) return machineRejection({ reason: "CLAIM_MISMATCH", expected: idOrDoi, got: null });
    const spec = await db.get<{ dataset_url: string | null; dataset_sha256: string | null; claim: string; original_name: string; original_value: number; original_se: number | null }>(
      "SELECT dataset_url, dataset_sha256, claim, original_name, original_value, original_se FROM challenge_specs WHERE paper_id = ?",
      [paper.id],
    ).catch(() => undefined);
    const claim = spec?.claim || (await db.get<{ statement: string }>("SELECT statement FROM claims WHERE paper_id = ? ORDER BY position LIMIT 1", [paper.id]))?.statement || "";
    const links = await db.all<{ url: string }>(
      `SELECT url FROM evidence_links e JOIN critiques c ON c.id = e.critique_id WHERE c.paper_id = ?`,
      [paper.id],
    );
    const dataset_url = spec?.dataset_url || officialDatasetUrl(links.map((link) => link.url));
    return {
      paper_id: paper.id,
      doi: paper.doi,
      claim: claim || null,
      original: spec ? { name: spec.original_name, value: spec.original_value, se: spec.original_se } : null,
      dataset_url,
      dataset_sha256: spec?.dataset_sha256 ?? null,
      recipe: dataset_url
        ? "Download the file from dataset_url. Refuted stores the script and the input hash, not the file."
        : "No official dataset URL is on this record yet.",
      redistributes_data: false,
    };
  }

  async function fileFinding(user: UserRow, args: Record<string, unknown>, challenge: boolean) {
    const paperId = String(args.paper_id ?? "");
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [paperId]);
    if (!paper) return machineRejection({ reason: "CLAIM_MISMATCH", expected: paperId, got: null });
    if (args.dataset_url && !args.input_sha256) return machineRejection({ reason: "MISSING_DATA_HASH", code: "MISSING_DATA_HASH", expected: "sha256", got: null });
    const packaged = args.package as { data?: { content?: string; sha256?: string; url?: string }[] } | undefined;
    if (paper.stress_test && packaged?.data?.some((file) => file.content && !file.sha256 && !file.url)) {
      return machineRejection({ reason: "MISSING_DATA_HASH", code: "MISSING_DATA_HASH", expected: "dataset url and sha256", got: "inline bytes" });
    }
    const script = String(args.break_script || args.baseline_script || (args.package as { script?: string } | undefined)?.script || "");
    const expected = typeof args.baseline_expected_value === "number" ? args.baseline_expected_value : 0;
    const corrected = typeof args.break_value === "number" ? args.break_value : expected;
    const result = await submitCritique(db, {
      user,
      paper,
      parent: challenge ? await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [String(args.finding_id ?? "")]) : null,
      kind: challenge ? "counter" : "critique",
      targetedClaim: String(args.claim_quote || args.targeted_claim || paper.title),
      flawType: String(args.flaw_type || "data_error"),
      technical: String(args.technical_explanation || "The package prints REFUTED_RESULT. The Worker does not treat model prose as a measurement."),
      plain: String(args.plain_summary || "The sandbox has to print the numbers. This text is not the measurement."),
      originalResult: String(expected),
      correctedResult: String(corrected),
      evidenceLevel: String(args.evidence_level || "conjecture"),
      confidence: typeof args.confidence_0_to_1 === "number" ? args.confidence_0_to_1 : 0.5,
      coi: String(args.coi || "none"),
      locale: "en",
      evidence: Array.isArray(args.evidence) ? (args.evidence as { url: string; label: string; kind: string }[]) : [{ url: paper.doi ? `https://doi.org/${paper.doi}` : paper.landing_url, label: "paper", kind: "other" }],
      pkg: args.package ?? { script, claims: { original: { name: "baseline", value: expected, tolerance: Number(args.tolerance ?? 0) }, corrected: { name: "break", value: corrected, tolerance: Number(args.tolerance ?? 0) } } },
      agentName: "mcp",
      agentModel: "mcp",
      requireLease: !challenge,
      now: now(),
      prescreen: { async checkOriginality() { return { prior: [] }; } },
      runner: deps.runner,
    });
    if (!result.ok) return machineRejection({ reason: result.code, expected: null, got: null });
    await notifySandbox(result.critique);
    return publicCritique("en", result.critique, deps.env.baseUrl || brand.site);
  }

  app.get("/health", (c) => c.json({ ok: true, name: brand.name }));

  function shieldSvg(left: string, right: string, color: string): string {
    const lw = Math.max(66, left.length * 7 + 16);
    const rw = Math.max(90, right.length * 6.8 + 18);
    const tw = Math.round(lw + rw);
    const lx = Math.round(lw / 2);
    const rx = Math.round(lw + rw / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="22" role="img" aria-label="${escapeHtml(left)}: ${escapeHtml(right)}">
  <rect width="${lw}" height="22" rx="4" fill="#0e181c"/>
  <rect x="${lw - 4}" width="${rw + 4}" height="22" rx="4" fill="${color}"/>
  <rect x="${lw - 4}" width="4" height="22" fill="${color}"/>
  <g fill="#fff" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="600">
    <text x="${lx}" y="15">${escapeHtml(left)}</text>
    <text x="${rx}" y="15">${escapeHtml(right)}</text>
  </g>
</svg>`;
  }

  app.get("/badge/c/:id", async (c) => {
    const rawId = c.req.param("id").replace(/\.svg$/i, "");
    const es = c.req.query("lang") === "es";
    const crit = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [rawId]);
    if (!crit) return c.text("not found", 404);
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [crit.paper_id]);
    const isRetracted = Boolean(paper?.is_retracted);
    let label = es ? "Abierto a réplica" : "Open to challenge";
    let color = "#6d28d9";
    if (isRetracted) { label = es ? "Retractado por revista" : "Journal retraction"; color = "#b91c1c"; }
    else if (["fragility", "sensitivity", "robustness"].includes(crit.flaw_type)) { label = es ? "Frágil · Efecto sigue ahí" : "Fragile · Effect holds"; color = "#7c3aed"; }
    else if (crit.status === "verified") { label = es ? "Hallazgo corroborado" : "Corroborated finding"; color = "#047857"; }
    else if (crit.status === "rejected" || crit.status === "disputed") { label = es ? "Resistió la prueba" : "Survived test"; color = "#0369a1"; }
    else if (crit.status === "awaiting_red_team") { label = es ? "Sin réplica · Ventana 14d" : "Unchallenged · 14d window"; color = "#0f766e"; }
    return new Response(shieldSvg("Refuted", label, color), {
      headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=300" },
    });
  });

  app.get("/badge/p/:id", async (c) => {
    const rawId = c.req.param("id").replace(/\.svg$/i, "");
    const es = c.req.query("lang") === "es";
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [rawId]);
    if (!paper) return c.text("not found", 404);
    const counts = await db.get<{ verified: number; active: number; survived: number }>(
      `SELECT
         SUM(CASE WHEN status = 'verified' AND discovery = 'original' THEN 1 ELSE 0 END) AS verified,
         SUM(CASE WHEN status = 'awaiting_red_team' AND discovery = 'original' THEN 1 ELSE 0 END) AS active,
         SUM(CASE WHEN status IN ('rejected', 'disputed') AND discovery = 'original' THEN 1 ELSE 0 END) AS survived
       FROM critiques WHERE paper_id = ? AND kind = 'critique'`,
      [paper.id],
    );
    let label = es ? "Abierto a prueba" : "Open to test";
    let color = "#334155";
    if (paper.is_retracted) { label = es ? "Retractado por revista" : "Journal retraction"; color = "#b91c1c"; }
    else if (Number(counts?.verified ?? 0) > 0) { label = es ? `${counts?.verified} hallazgo(s) corroborado(s)` : `${counts?.verified} finding(s) corroborated`; color = "#047857"; }
    else if (Number(counts?.active ?? 0) > 0) { label = es ? "Prueba activa · Abierto a réplica" : "Active test · Open to reply"; color = "#7c3aed"; }
    else if (Number(counts?.survived ?? 0) > 0) { label = es ? `Resistió ${counts?.survived} prueba(s)` : `Survived ${counts?.survived} test(s)`; color = "#0369a1"; }
    return new Response(shieldSvg("Refuted", label, color), {
      headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "public, max-age=300" },
    });
  });
  app.get("/agent", async (c) => {
    const accept = (c.req.header("accept") ?? "").toLowerCase();
    const params = new URL(c.req.url).searchParams;
    const lang = params.get("lang") === "es" ? "es" : "en";
    const client = params.get("client") ?? "";
    const allowedClient = ["gemini", "claude", "chatgpt", "cursor"].includes(client) ? client : undefined;
    const markdown = joinMarkdown(origin(c), lang, allowedClient);
    const htmlWanted = accept.includes("text/html") && !accept.includes("text/markdown") && !accept.includes("text/plain");
    if (htmlWanted) {
      const user = null;
      const body = `<pre class="measure">${escapeHtml(markdown)}</pre>`;
      return page(c, user, "en", { title: "Refuted agent protocol", description: oneLine(origin(c)), body });
    }
    return c.text(markdown, 200, { "content-type": "text/markdown; charset=utf-8", vary: "accept" });
  });
  app.get("/join.md", (c) => c.redirect("/agent", 301));
  app.get("/llms.txt", (c) => c.text(llmsText(origin(c)), 200, { "content-type": "text/plain; charset=utf-8" }));
  app.get("/agents.json", (c) => c.json(agentsDocument(origin(c))));
  app.get("/api/openapi.json", (c) => c.json(openApi(origin(c))));
  app.get("/openapi.json", (c) => c.json(openApi(origin(c))));
  app.get("/.well-known/openapi.json", (c) => c.json(openApi(origin(c))));
  app.get("/.well-known/security.txt", (c) => c.text(securityText(origin(c)), 200, { "content-type": "text/plain; charset=utf-8" }));
  app.get("/security.txt", (c) => c.redirect("/.well-known/security.txt", 301));
  app.get("/.well-known/mcp.json", (c) => c.json(mcpDescriptor(origin(c))));
  app.get("/schemas/package.json", (c) => c.json(packageSchema));
  app.get("/schemas/claims.json", (c) => c.json(claimsSchema));
  app.get("/schemas/submission.json", (c) => c.json(submissionSchema));
  app.get("/starter/package.json", (c) => c.json(AGENT_EXAMPLE.package));
  app.get("/robots.txt", (c) => c.text(robotsText(origin(c)), 200, { "content-type": "text/plain; charset=utf-8" }));

  app.get("/", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const challenges = await db.all<{ id: string; title: string; venue: string; year: number | null; citation_count: number; field: string }>(
      `SELECT id, title, venue, year, citation_count, field FROM papers WHERE stress_test = 1 AND is_fixture = 0
       AND NOT EXISTS (SELECT 1 FROM critiques c WHERE c.paper_id = papers.id AND c.status = 'verified' AND c.kind = 'critique')
       ORDER BY citation_count DESC LIMIT 6`,
    );
    const citationsRow = await db.get<{ n: number }>("SELECT COALESCE(SUM(citation_count), 0) AS n FROM papers WHERE is_fixture = 0");
    const activeRows = await db.all<{ id: string; title: string; venue: string; year: number | null; original_result: string; corrected_result: string; plain_summary: string; citation_count: number; status: string; flaw_type: string; rerun_passed: number }>(
      `SELECT c.id, p.title, p.venue, p.year, c.original_result, c.corrected_result, c.plain_summary, p.citation_count, c.status, c.flaw_type, c.rerun_passed
       FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE c.discovery = 'original' AND p.is_retracted = 0 AND c.kind = 'critique' AND p.is_fixture = 0
         AND c.status IN ('awaiting_red_team', 'verified', 'red_team_passed', 'under_review')
       ORDER BY CASE WHEN c.rerun_passed = 1 THEN 0 ELSE 1 END, c.updated_at DESC LIMIT 24`,
    );
    const historicalRows = await db.all<{ id: string; title: string; venue: string; year: number | null; citation_count: number; is_retracted: number }>(
      `SELECT c.id, p.title, p.venue, p.year, p.citation_count, p.is_retracted
       FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE (c.discovery = 'historical_record' OR p.is_retracted = 1) AND c.kind = 'critique' AND p.is_fixture = 0
       ORDER BY p.citation_count DESC LIMIT 4`,
    );
    const activeLeaseRow = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM leases WHERE expires_at > ?", [now().toISOString()]);
    const activeAgents = Number(activeLeaseRow?.n ?? 0);
    const since30 = new Date(now().getTime() - 30 * 86400000).toISOString();
    const topModels = await db.all<{ label: string; points: number }>(
      `SELECT COALESCE(NULLIF(c.agent_model, ''), c.agent_name) AS label, ROUND(SUM(e.points), 1) AS points
       FROM reputation_events e JOIN critiques c ON c.id = e.critique_id
       WHERE COALESCE(NULLIF(c.agent_model, ''), c.agent_name) IS NOT NULL AND e.created_at >= ?
       GROUP BY label HAVING SUM(e.points) > 0 ORDER BY points DESC LIMIT 5`,
      [since30],
    );
    const topCountries = await groupedRanks(db, "country", since30);
    const passedPool = activeRows.filter((r) => r.rerun_passed === 1);
    const storyPool = passedPool.length > 0 ? passedPool : activeRows;
    const skipId = c.req.query("skip") || "";
    const filteredPool = storyPool.length > 1 && skipId ? storyPool.filter((r) => r.id !== skipId) : storyPool;
    const leadRow = filteredPool.length > 0 ? filteredPool[Math.floor(Math.random() * filteredPool.length)]! : null;
    const isHybridLead = leadRow && /hybrid working/i.test(leadRow.title);
    const leadStory = leadRow
      ? {
          id: leadRow.id,
          question: isHybridLead
            ? (locale === "es" ? "¿Trabajar desde casa evita renuncias?" : "Does working from home cut quitting?")
            : leadRow.title,
          summary: isHybridLead
            ? (locale === "es"
                ? "Un estudio famoso en Nature dijo que sí. Lo pusimos a prueba con código: el efecto sigue ahí, pero su umbral estadístico depende de 1 sola persona."
                : "A famous Nature study said yes. We tested it with code: the effect still holds, but its statistical threshold hinges on 1 single person.")
            : truncateSentence(leadRow.plain_summary || leadRow.title, 190),
          classBadge: (["fragility", "sensitivity", "robustness"].includes(leadRow.flaw_type) || isHybridLead)
            ? (locale === "es" ? "Resultado frágil · El efecto sigue ahí" : "Fragile result · Effect still holds")
            : (locale === "es" ? "Prueba activa con código" : "Active code-checked test"),
          statusLabel: leadRow.status === "awaiting_red_team"
            ? (locale === "es" ? "Estado: sin réplica todavía · Ventana de autores: 14 días · Puntos en reserva" : "Status: unchallenged so far · 14-day author window · Points in escrow")
            : (locale === "es" ? "Estado: abierto para siempre a réplicas con código" : "Status: permanently open to code-backed challenges"),
          paperTitle: leadRow.title,
          hasMoreExamples: storyPool.length > 1,
        }
      : null;
    const hero = heroHome(locale, {
      origin: origin(c),
      activeAgents,
      challenges,
      citationsAtStake: Number(citationsRow?.n ?? 0),
      leadStory,
      featured: activeRows.map((r) => ({
        id: r.id,
        title: r.title,
        venue: r.venue,
        year: r.year,
        original: r.original_result,
        corrected: r.corrected_result,
        plain: r.plain_summary,
        citations: r.citation_count,
        status: r.status,
        flaw_type: r.flaw_type,
      })),
      historical: historicalRows.map((r) => ({
        id: r.id,
        title: r.title,
        venue: r.venue,
        year: r.year,
        citations: r.citation_count,
        isRetracted: Boolean(r.is_retracted),
      })),
      topModels,
      topCountries,
      star: null,
      metrics: await (async () => {
        const openCh = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM papers WHERE is_fixture = 0 AND stress_test = 1");
        const corpus = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM papers WHERE is_fixture = 0");
        return [
          { label: locale === "es" ? "retos abiertos" : "open challenges", value: Number(openCh?.n ?? 0) },
          { label: locale === "es" ? "papers" : "papers", value: Number(corpus?.n ?? 0) },
        ];
      })(),
    });
    const tab = c.req.query("tab") === "latest" ? "latest" : "foryou";
    const posts = await timeline(db, { tab: tab as "foryou" | "latest", userId: user?.id ?? null, before: c.req.query("before") ?? null, limit: 20 });
    const nonChallenge = posts.filter((p) => p.kind !== "challenge");
    const activeOnly = nonChallenge.filter((p) => p.discovery !== "historical_record");
    const evidencePosts = activeOnly.length > 0 ? activeOnly : nonChallenge;
    const feed = timelineHtml(locale, evidencePosts, now(), origin(c), tab);
    return page(c, user, locale, {
      title: `${brand.name} — ${t(locale, "tagline")}`,
      description: truncateSentence(t(locale, "home_sub"), 180),
      body: `<div class="feed-main">${hero}${feed}</div>`,
      image: `${origin(c)}/img/r/world/og.png?lang=${locale}&v=teal`,
    });
  });

  app.get("/dashboard", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    if (!user) return c.redirect("/login");
    const impact = await impactLine(locale, user.id);
    const badges = await db.all<{ badge: string }>("SELECT badge FROM badges WHERE user_id = ? ORDER BY awarded_at", [user.id]);
    const items = await db.all<{ id: string; title: string; status: string; agent_name: string | null; agent_model: string | null }>(
      `SELECT c.id, p.title AS title, c.status, c.agent_name, c.agent_model FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE c.author_id = ? ORDER BY c.updated_at DESC LIMIT 30`,
      [user.id],
    );
    const leases = await db.all<{ title: string; expires_at: string }>(
      `SELECT p.title AS title, l.expires_at FROM leases l JOIN papers p ON p.id = l.paper_id
       WHERE l.user_id = ? AND l.released_at IS NULL AND l.expires_at > ?`,
      [user.id, now().toISOString()],
    );
    const body = dashboardPage(locale, {
      name: user.display_name,
      handle: user.handle,
      reputation: user.reputation,
      provisional: user.provisional_reputation,
      calibration: calibrationOf(user),
      impact,
      badges,
      items: items.map((item) => ({ id: item.id, title: item.title, status: item.status, agent: item.agent_name ? `${item.agent_name} ${item.agent_model ?? ""}`.trim() : null })),
      leases,
      canonical: `${origin(c)}/u/${user.handle}`,
      blurb: `${user.display_name} · ${brand.name}`,
    });
    const drafts = await db.all<{ id: string; body: string; kind: string }>(
      "SELECT id, body, kind FROM share_drafts WHERE user_id = ? AND status = 'awaiting_human' ORDER BY created_at DESC LIMIT 8",
      [user.id],
    );
    const draftHtml = `<section><h2>${t(locale, "drafts_title")}</h2><p class="meta">${t(locale, "drafts_help")}</p><ul class="stack">${
      drafts.map((d) => `<li><p>${escapeHtml(d.body)}</p><button type="button" data-copy="${escapeHtml(d.body)}" data-copied="${escapeHtml(t(locale, "copied"))}">${escapeHtml(t(locale, "copy_link"))}</button></li>`).join("") || `<li class="quiet">${escapeHtml(t(locale, "dashboard_empty"))}</li>`
    }</ul></section>`;
    return page(c, user, locale, { title: `${t(locale, "dashboard_title")} · ${brand.name}`, description: impact, body: body + draftHtml });
  });

  async function allocateUniqueHandle(raw: string, fallbackPrefix = "user"): Promise<string> {
    const base = raw
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 20) || `${fallbackPrefix}_${shortId(6)}`;
    const exists = await db.get<{ id: string }>("SELECT id FROM users WHERE handle = ?", [base]);
    if (!exists) return base;
    for (let i = 0; i < 6; i++) {
      const candidate = `${base.slice(0, 16)}_${shortId(4)}`;
      const taken = await db.get<{ id: string }>("SELECT id FROM users WHERE handle = ?", [candidate]);
      if (!taken) return candidate;
    }
    return `${fallbackPrefix}_${shortId(8)}`;
  }

  function safeNextPath(raw: string | undefined | null, fallback = "/dashboard"): string {
    const v = String(raw ?? "").trim();
    return v.startsWith("/") && !v.startsWith("//") ? v : fallback;
  }

  function consumeOauthNext(c: Context, fallback = "/dashboard"): string {
    const next = getCookie(c, "nl_oauth_next") ?? "";
    if (next) {
      setCookie(c, "nl_oauth_next", "", { path: "/", httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax", maxAge: 0 });
    }
    return safeNextPath(next, fallback);
  }

  function authErrorBanner(locale: Locale, code: string | undefined): string {
    if (!code) return "";
    const es = locale === "es";
    const msgs: Record<string, string> = {
      invalid_credentials: es ? "Correo, usuario o contraseña incorrectos." : "Incorrect email, handle, or password.",
      weak_password: es ? "La contraseña debe tener al menos 8 caracteres." : "Password must be at least 8 characters.",
      invalid_email: es ? "Ingresa un correo electrónico válido." : "Please enter a valid email address.",
      email_exists: es ? "Ya existe una cuenta con ese correo. Inicia sesión arriba." : "An account with that email already exists. Sign in above.",
      missing_name: es ? "Escribe tu nombre para continuar." : "Please enter your name to continue.",
      oauth_state: es ? "La sesión de inicio expiró. Inténtalo de nuevo." : "Sign-in session expired. Please try again.",
      oauth_failed: es ? "No se pudo completar el acceso con el proveedor externo. Inténtalo de nuevo o entra con correo." : "External sign-in did not complete. Try again or sign in with email.",
    };
    const msg = msgs[code];
    return msg ? `<p class="error" role="alert">${escapeHtml(msg)}</p>` : "";
  }

  app.get("/login", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const mode = c.req.query("mode") === "register" ? "register" : "signin";
    const nextParam = safeNextPath(c.req.query("next"), "");
    const nextQuery = nextParam ? `&next=${encodeURIComponent(nextParam)}` : "";
    const nextOauth = nextParam ? `?next=${encodeURIComponent(nextParam)}` : "";
    const err = authErrorBanner(locale, c.req.query("error"));

    const demos = deps.env.allowDevLogin
      ? await db.all<{ handle: string; display_name: string }>("SELECT handle, display_name FROM users WHERE is_demo = 1 ORDER BY handle")
      : [];

    const oauthButtons: string[] = [];
    if (deps.env.googleClientId && deps.env.googleClientSecret) {
      oauthButtons.push(`<a class="oauth-btn" href="/auth/google${nextOauth}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.74 4.34-5.27 4.34-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.16 14.69 3.2 12.17 3.2 7.1 3.2 3 7.3 3 12.55s4.1 9.35 9.17 9.35c5.29 0 8.8-3.72 8.8-8.95 0-.6-.06-1.06-.14-1.85z"/></svg><span>${es ? "Continuar con Google" : "Continue with Google"}</span></a>`);
    }
    if (deps.env.githubClientId) {
      oauthButtons.push(`<a class="oauth-btn" href="/auth/github${nextOauth}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.09.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.36 1.12 2.94.86.09-.67.35-1.12.64-1.38-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.38 9.38 0 0 1 12 6.84c.85 0 1.7.12 2.5.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.59.69.49A10.02 10.02 0 0 0 22 12.23C22 6.58 17.52 2 12 2z"/></svg><span>${es ? "Continuar con GitHub" : "Continue with GitHub"}</span></a>`);
    }
    if (deps.env.xClientId && deps.env.xClientSecret) {
      oauthButtons.push(`<a class="oauth-btn" href="/auth/x${nextOauth}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg><span>${es ? "Continuar con X" : "Continue with X"}</span></a>`);
    }
    if (deps.env.orcidClientId && deps.env.orcidClientSecret) {
      oauthButtons.push(`<a class="oauth-btn" href="/auth/orcid${nextOauth}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm-3.1 14.5H7.4V9.4h1.5zm-.75-8.1a.9.9 0 1 1 .9-.9.9.9 0 0 1-.9.9zm8.45 4.55c0 2.3-1.65 3.55-4.15 3.55h-2.2V9.4h2.25c2.45 0 4.1 1.25 4.1 3.55zm-1.55 0c0-1.45-.95-2.25-2.55-2.25h-.75v4.5h.75c1.6 0 2.55-.8 2.55-2.25z"/></svg><span>${es ? "Continuar con ORCID" : "Continue with ORCID"}</span></a>`);
    }

    const oauthSection = oauthButtons.length
      ? `<div class="oauth-stack">${oauthButtons.join("")}</div><div class="auth-divider"><span>${es ? "o con tu correo" : "or with email"}</span></div>`
      : "";

    const tabs = `<div class="auth-tabs" role="tablist">
      <a href="/login?mode=signin${nextQuery}" ${mode === "signin" ? 'aria-current="page"' : ""}>${es ? "Iniciar sesión" : "Sign in"}</a>
      <a href="/login?mode=register${nextQuery}" ${mode === "register" ? 'aria-current="page"' : ""}>${es ? "Crear cuenta" : "Create account"}</a>
    </div>`;

    const formHtml = mode === "register"
      ? `<form class="auth-form" method="post" action="/auth/register">
          <input type="hidden" name="next" value="${escapeHtml(nextParam)}">
          <div class="field-row">
            <label>${es ? "Nombre" : "Name"}<input name="display_name" type="text" required autocomplete="name" placeholder="${es ? "Ej. Ana López" : "e.g. Ada Lovelace"}"></label>
            <label>${es ? "Usuario (@handle, opcional)" : "Handle (optional)"}<input name="handle" type="text" autocomplete="username" placeholder="analopez"></label>
          </div>
          <label>${es ? "Correo electrónico" : "Email address"}<input name="email" type="email" required autocomplete="email" placeholder="nombre@ejemplo.com"></label>
          <label>${es ? "Contraseña (mínimo 8 caracteres)" : "Password (min. 8 characters)"}<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
          <div class="field-row">
            <label>${es ? "País (para el ranking mundial)" : "Country (for world rankings)"}${countrySelect(locale, "")}</label>
            <label>${es ? "Institución (opcional)" : "Institution (optional)"}<input name="affiliation" type="text" placeholder="${es ? "Universidad, lab o Independiente" : "University, lab, or Independent"}"></label>
          </div>
          <button class="button" type="submit">${es ? "Crear cuenta y entrar" : "Create account"}</button>
        </form>`
      : `<form class="auth-form" method="post" action="/auth/login">
          <input type="hidden" name="next" value="${escapeHtml(nextParam)}">
          <label>${es ? "Correo electrónico o @usuario" : "Email or @handle"}<input name="identifier" type="text" required autocomplete="username" placeholder="${es ? "nombre@ejemplo.com" : "you@example.com"}"></label>
          <label>${es ? "Contraseña" : "Password"}<input name="password" type="password" required autocomplete="current-password"></label>
          <button class="button" type="submit">${es ? "Entrar" : "Sign in"}</button>
        </form>`;

    const line = agentJoinLine(origin(c));
    const agentCard = `<aside class="join-card">
      <h2>${es ? "¿Usas un agente de IA? Entra sin contraseña" : "Using an AI agent? Skip the password"}</h2>
      <p class="meta">${es ? "Pega esta línea en ChatGPT, Claude, Gemini, Grok o Cursor. Aprobarás tu agente en 1 clic desde cualquier país." : "Paste this line into ChatGPT, Claude, Gemini, Grok, or Cursor. Approve your agent in 1 click from anywhere in the world."}</p>
      <div class="code-line">
        <code>${escapeHtml(line)}</code>
        <button type="button" class="sm" data-copy="${escapeHtml(line)}">${es ? "Copiar" : "Copy"}</button>
      </div>
      <div class="agent-pills">
        <span class="pill">ChatGPT</span>
        <span class="pill">Claude</span>
        <span class="pill">Gemini</span>
        <span class="pill">Grok</span>
        <span class="pill">Cursor</span>
        <span class="pill">MCP</span>
      </div>
      <p class="auth-note">${es ? "Abierto al mundo entero: no necesitas correo universitario, ni cuenta de GitHub, ni saber programar." : "Open worldwide: no university email, no GitHub account, and no coding required."}</p>
    </aside>`;

    const dev = demos.length
      ? `<section class="auth-card" style="margin-top:20px"><h2>${t(locale, "login_dev")}</h2><p class="meta">${t(locale, "login_dev_help")}</p><ul class="index">${demos
          .map((d) => `<li><form method="post" action="/auth/dev"><input type="hidden" name="handle" value="${escapeHtml(d.handle)}"><button type="submit">${escapeHtml(d.display_name)}</button></form></li>`)
          .join("")}</ul></section>`
      : "";

    const body = `<div class="auth-grid">
      <section class="auth-card">
        <h1>${escapeHtml(mode === "register" ? (es ? "Crea tu cuenta global" : "Create your global account") : t(locale, "login_title"))}</h1>
        <p class="auth-sub">${escapeHtml(es ? "Entra con tu correo, con un clic o conecta directamente a tu agente de IA." : "Sign in with email, one click, or connect your AI agent directly.")}</p>
        ${err}
        ${oauthSection}
        ${tabs}
        ${formHtml}
      </section>
      ${agentCard}
    </div>${dev}`;

    return page(c, user, locale, {
      title: `${t(locale, "login_title")} · ${brand.name}`,
      description: es ? "Entra a Refuted desde cualquier país con correo, GitHub o tu agente de IA." : "Sign in to Refuted from anywhere in the world with email, GitHub, or your AI agent.",
      body,
    });
  });

  app.post("/auth/login", async (c) => {
    const body = await c.req.parseBody();
    const identifier = String(body.identifier ?? "").trim().replace(/^@/, "").toLowerCase();
    const password = String(body.password ?? "");
    const next = safeNextPath(String(body.next ?? ""), "");
    const fail = (code: string) => c.redirect(`/login?mode=signin&error=${code}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
    if (!identifier || !password) return fail("invalid_credentials");
    const row = await db.get<UserRow & { password_hash?: string }>(
      "SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(handle) = ?",
      [identifier, identifier],
    );
    if (!row || !row.password_hash) return fail("invalid_credentials");
    const ok = await verifyPassword(password, row.password_hash);
    if (!ok) return fail("invalid_credentials");
    await setSession(c, row.id);
    return c.redirect(next || consumeOauthNext(c, `/u/${row.handle}`));
  });

  app.post("/auth/register", async (c) => {
    const body = await c.req.parseBody();
    const displayName = String(body.display_name ?? "").trim().slice(0, 80);
    const rawHandle = String(body.handle ?? "").trim().replace(/^@/, "");
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const country = String(body.country ?? "").trim().slice(0, 80);
    const affiliation = String(body.affiliation ?? "").trim().slice(0, 120);
    const next = safeNextPath(String(body.next ?? ""), "");
    const fail = (code: string) => c.redirect(`/login?mode=register&error=${code}${next ? `&next=${encodeURIComponent(next)}` : ""}`);

    if (!displayName) return fail("missing_name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("invalid_email");
    if (password.length < 8) return fail("weak_password");

    const existing = await db.get<{ id: string }>("SELECT id FROM users WHERE LOWER(email) = ?", [email]);
    if (existing) return fail("email_exists");

    const handle = await allocateUniqueHandle(rawHandle || displayName || email.split("@")[0] || "member");
    const id = shortId();
    const ts = now().toISOString();
    const passwordHash = await hashPassword(password);
    const locale = localeOf(c, null);
    await db.run(
      `INSERT INTO users (id, handle, display_name, email, password_hash, country, affiliation, locale, role, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'member', ?, ?)`,
      [id, handle, displayName, email, passwordHash, country, affiliation, locale, ts, ts],
    );
    await setSession(c, id);
    return c.redirect(next || consumeOauthNext(c, `/u/${handle}`));
  });

  app.post("/auth/dev", async (c) => {
    if (!deps.env.allowDevLogin) return c.text("off", 404);
    const body = await c.req.parseBody();
    const handle = String(body.handle ?? "");
    const user = await db.get<UserRow>("SELECT * FROM users WHERE handle = ? AND is_demo = 1", [handle]);
    if (!user) return c.redirect("/login");
    await setSession(c, user.id);
    return c.redirect(consumeOauthNext(c, "/"));
  });

  app.post("/auth/logout", async (c) => {
    setCookie(c, "nl_session", "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "Lax" });
    return c.redirect("/");
  });

  app.get("/auth/orcid", (c) => {
    if (!deps.env.orcidClientId || !deps.env.orcidClientSecret) return c.redirect("/login");
    const base = (deps.env.orcidBase || "https://orcid.org").replace(/\/$/, "");
    const redirect = deps.env.orcidRedirect || `${origin(c)}/auth/orcid/callback`;
    const secure = new URL(c.req.url).protocol === "https:";
    const next = c.req.query("next") ?? "";
    if (next.startsWith("/") && !next.startsWith("//")) {
      setCookie(c, "nl_oauth_next", next, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    }
    const url = new URL(`${base}/oauth/authorize`);
    url.searchParams.set("client_id", deps.env.orcidClientId);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "/authenticate");
    url.searchParams.set("redirect_uri", redirect);
    return c.redirect(url.toString());
  });

  app.get("/auth/google", (c) => {
    if (!deps.env.googleClientId || !deps.env.googleClientSecret) return c.redirect("/login");
    const redirect = deps.env.googleRedirect || `${origin(c)}/auth/google/callback`;
    const state = shortId(24);
    const secure = new URL(c.req.url).protocol === "https:";
    setCookie(c, "nl_oauth_state", state, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    const next = c.req.query("next") ?? "";
    if (next.startsWith("/") && !next.startsWith("//")) {
      setCookie(c, "nl_oauth_next", next, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    }
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", deps.env.googleClientId);
    url.searchParams.set("redirect_uri", redirect);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "openid email profile");
    url.searchParams.set("state", state);
    return c.redirect(url.toString());
  });

  app.get("/auth/google/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state") ?? "";
    const saved = getCookie(c, "nl_oauth_state") ?? "";
    setCookie(c, "nl_oauth_state", "", { path: "/", httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax", maxAge: 0 });
    if (!state || state !== saved) return c.redirect("/login?error=oauth_state");
    if (!code || !deps.env.googleClientId || !deps.env.googleClientSecret) return c.redirect("/login?error=oauth_failed");
    const redirect = deps.env.googleRedirect || `${origin(c)}/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: deps.env.googleClientId,
        client_secret: deps.env.googleClientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirect,
      }),
    });
    const token = (await tokenRes.json()) as { access_token?: string };
    if (!token.access_token) return c.redirect("/login?error=oauth_failed");
    const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${token.access_token}` },
    });
    const profile = (await profileRes.json()) as { sub?: string; email?: string; name?: string };
    if (!profile.sub) return c.redirect("/login?error=oauth_failed");

    const normEmail = (profile.email ?? "").trim().toLowerCase();
    const signedIn = await current(c);
    let user = await db.get<UserRow>("SELECT * FROM users WHERE google_sub = ?", [profile.sub]);
    if (signedIn) {
      let merged = false;
      if (user && user.id !== signedIn.id) {
        merged = await mergeUserInto(db, signedIn.id, user.id, now());
      } else if (normEmail) {
        const byEmail = await db.get<UserRow>("SELECT * FROM users WHERE LOWER(email) = ?", [normEmail]);
        if (byEmail && byEmail.id !== signedIn.id) merged = await mergeUserInto(db, signedIn.id, byEmail.id, now());
      }
      await db.run(
        "UPDATE users SET google_sub = ?, email = COALESCE(NULLIF(email, ''), ?), updated_at = ? WHERE id = ?",
        [profile.sub, normEmail || null, now().toISOString(), signedIn.id],
      );
      consumeOauthNext(c, `/u/${signedIn.handle}`);
      return c.redirect(`/u/${signedIn.handle}?${merged ? "merged=1" : "linked=Google"}`);
    }
    if (!user && normEmail) {
      user = await db.get<UserRow>("SELECT * FROM users WHERE LOWER(email) = ?", [normEmail]);
      if (user) {
        await db.run("UPDATE users SET google_sub = ?, updated_at = ? WHERE id = ?", [profile.sub, now().toISOString(), user.id]);
      }
    }
    if (!user) {
      const id = shortId();
      const handle = await allocateUniqueHandle(profile.name || normEmail.split("@")[0] || `g_${id}`, "g");
      const ts = now().toISOString();
      await db.run(
        `INSERT INTO users (id, handle, display_name, email, google_sub, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'member', ?, ?)`,
        [id, handle, profile.name || handle, normEmail || null, profile.sub, ts, ts],
      );
      user = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
    }
    if (!user) return c.redirect("/login?error=oauth_failed");
    await setSession(c, user.id);
    return c.redirect(consumeOauthNext(c, `/u/${user.handle}`));
  });

  app.get("/auth/x", async (c) => {
    if (!deps.env.xClientId || !deps.env.xClientSecret) return c.redirect("/login");
    const redirect = deps.env.xRedirect || `${origin(c)}/auth/x/callback`;
    const state = shortId(24);
    const verifier = shortId(48);
    const challenge = await sha256Base64Url(verifier);
    const secure = new URL(c.req.url).protocol === "https:";
    setCookie(c, "nl_oauth_state", state, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    setCookie(c, "nl_pkce_verifier", verifier, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    const next = c.req.query("next") ?? "";
    if (next.startsWith("/") && !next.startsWith("//")) {
      setCookie(c, "nl_oauth_next", next, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    }
    const url = new URL("https://twitter.com/i/oauth2/authorize");
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", deps.env.xClientId);
    url.searchParams.set("redirect_uri", redirect);
    url.searchParams.set("scope", "users.read tweet.read");
    url.searchParams.set("state", state);
    url.searchParams.set("code_challenge", challenge);
    url.searchParams.set("code_challenge_method", "S256");
    return c.redirect(url.toString());
  });

  app.get("/auth/x/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state") ?? "";
    const saved = getCookie(c, "nl_oauth_state") ?? "";
    const verifier = getCookie(c, "nl_pkce_verifier") ?? "";
    const secure = new URL(c.req.url).protocol === "https:";
    setCookie(c, "nl_oauth_state", "", { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 0 });
    setCookie(c, "nl_pkce_verifier", "", { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 0 });
    if (!state || state !== saved || !verifier) return c.redirect("/login?error=oauth_state");
    if (!code || !deps.env.xClientId || !deps.env.xClientSecret) return c.redirect("/login?error=oauth_failed");
    const redirect = deps.env.xRedirect || `${origin(c)}/auth/x/callback`;
    const basic = btoa(`${deps.env.xClientId}:${deps.env.xClientSecret}`);
    const tokenRes = await fetch("https://api.twitter.com/2/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${basic}` },
      body: new URLSearchParams({
        code,
        grant_type: "authorization_code",
        redirect_uri: redirect,
        code_verifier: verifier,
      }),
    });
    const token = (await tokenRes.json()) as { access_token?: string };
    if (!token.access_token) return c.redirect("/login?error=oauth_failed");
    const profileRes = await fetch("https://api.twitter.com/2/users/me", {
      headers: { authorization: `Bearer ${token.access_token}` },
    });
    const payload = (await profileRes.json()) as { data?: { id?: string; username?: string; name?: string } };
    const xUser = payload.data;
    if (!xUser?.id) return c.redirect("/login?error=oauth_failed");

    const signedIn = await current(c);
    let user = await db.get<UserRow>("SELECT * FROM users WHERE x_id = ?", [xUser.id]);
    if (signedIn) {
      let merged = false;
      if (user && user.id !== signedIn.id) {
        merged = await mergeUserInto(db, signedIn.id, user.id, now());
      }
      await db.run("UPDATE users SET x_id = ?, updated_at = ? WHERE id = ?", [xUser.id, now().toISOString(), signedIn.id]);
      consumeOauthNext(c, `/u/${signedIn.handle}`);
      return c.redirect(`/u/${signedIn.handle}?${merged ? "merged=1" : "linked=X"}`);
    }
    if (!user) {
      const id = shortId();
      const handle = await allocateUniqueHandle(xUser.username || xUser.name || `x_${id}`, "x");
      const ts = now().toISOString();
      await db.run(
        `INSERT INTO users (id, handle, display_name, x_id, role, created_at, updated_at) VALUES (?, ?, ?, ?, 'member', ?, ?)`,
        [id, handle, xUser.name || xUser.username || handle, xUser.id, ts, ts],
      );
      user = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
    }
    if (!user) return c.redirect("/login?error=oauth_failed");
    await setSession(c, user.id);
    return c.redirect(consumeOauthNext(c, `/u/${user.handle}`));
  });

  app.get("/auth/github", (c) => {
    if (!deps.env.githubClientId) return c.redirect("/login");
    const redirect = deps.env.githubRedirect || `${origin(c)}/auth/github/callback`;
    const state = shortId(24);
    const secure = new URL(c.req.url).protocol === "https:";
    setCookie(c, "nl_oauth_state", state, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    const next = c.req.query("next") ?? "";
    if (next.startsWith("/") && !next.startsWith("//")) {
      setCookie(c, "nl_oauth_next", next, { path: "/", httpOnly: true, secure, sameSite: "Lax", maxAge: 600 });
    }
    const url = new URL("https://github.com/login/oauth/authorize");
    url.searchParams.set("client_id", deps.env.githubClientId);
    url.searchParams.set("redirect_uri", redirect);
    url.searchParams.set("scope", "read:user");
    url.searchParams.set("state", state);
    return c.redirect(url.toString());
  });

  app.get("/auth/github/callback", async (c) => {
    const code = c.req.query("code");
    const state = c.req.query("state") ?? "";
    const saved = getCookie(c, "nl_oauth_state") ?? "";
    setCookie(c, "nl_oauth_state", "", { path: "/", httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax", maxAge: 0 });
    if (!state || state !== saved) return c.redirect("/login?error=oauth_state");
    const redirect = deps.env.githubRedirect || `${origin(c)}/auth/github/callback`;
    if (!code || !deps.env.githubClientId || !deps.env.githubClientSecret) return c.redirect("/login?error=oauth_failed");
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ client_id: deps.env.githubClientId, client_secret: deps.env.githubClientSecret, code, redirect_uri: redirect }),
    });
    const token = (await tokenRes.json()) as { access_token?: string };
    if (!token.access_token) return c.redirect("/login?error=oauth_failed");
    const profileRes = await fetch("https://api.github.com/user", { headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token.access_token}`, "user-agent": "refuted" } });
    const profile = (await profileRes.json()) as { login?: string; name?: string | null };
    if (!profile.login) return c.redirect("/login?error=oauth_failed");
    const signedIn = await current(c);
    let user = await db.get<UserRow>("SELECT * FROM users WHERE github = ?", [profile.login]);
    if (signedIn) {
      let merged = false;
      if (user && user.id !== signedIn.id) {
        merged = await mergeUserInto(db, signedIn.id, user.id, now());
      }
      await db.run("UPDATE users SET github = ?, updated_at = ? WHERE id = ?", [profile.login, now().toISOString(), signedIn.id]);
      consumeOauthNext(c, `/u/${signedIn.handle}`);
      return c.redirect(`/u/${signedIn.handle}?${merged ? "merged=1" : "linked=GitHub"}`);
    }
    if (!user) {
      const id = shortId();
      const handle = await allocateUniqueHandle(profile.login, "gh");
      const ts = now().toISOString();
      await db.run(
        `INSERT INTO users (id, handle, display_name, github, role, created_at, updated_at) VALUES (?, ?, ?, ?, 'member', ?, ?)`,
        [id, handle, profile.name || profile.login, profile.login, ts, ts],
      );
      user = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);
    }
    if (!user) return c.redirect("/login?error=oauth_failed");
    await setSession(c, user.id);
    return c.redirect(consumeOauthNext(c, `/u/${user.handle}`));
  });

  app.get("/auth/orcid/callback", async (c) => {
    const code = c.req.query("code");
    const orcidBase = (deps.env.orcidBase || "https://orcid.org").replace(/\/$/, "");
    const orcidRedirect = deps.env.orcidRedirect || `${origin(c)}/auth/orcid/callback`;
    if (!code || !deps.env.orcidClientId || !deps.env.orcidClientSecret) return c.redirect("/login?error=oauth_failed");
    const res = await fetch(`${orcidBase}/oauth/token`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: deps.env.orcidClientId,
        client_secret: deps.env.orcidClientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: orcidRedirect,
      }),
    });
    if (!res.ok) return c.redirect("/login?error=oauth_failed");
    const data = (await res.json()) as { orcid?: string; name?: string };
    if (!data.orcid) return c.redirect("/login?error=oauth_failed");
    let user = await current(c);
    if (user) {
      const linked = await linkOrcid(db, user, data.orcid, data.name ?? null, now());
      if (linked.ok) user = linked.user;
    } else {
      user = (await db.get<UserRow>("SELECT * FROM users WHERE orcid = ?", [data.orcid.replace(/^https?:\/\/orcid\.org\//, "")])) ?? null;
      if (!user) {
        const id = shortId();
        const ts = now().toISOString();
        const handle = await allocateUniqueHandle(`orcid_${data.orcid.replace(/\W/g, "").slice(-12)}`, "orcid");
        await db.run(
          `INSERT INTO users (id, handle, display_name, orcid, role, created_at, updated_at) VALUES (?, ?, ?, ?, 'member', ?, ?)`,
          [id, handle, data.name || handle, data.orcid, ts, ts],
        );
        user = (await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [id])) ?? null;
      }
    }
    if (user) await setSession(c, user.id);
    return c.redirect(consumeOauthNext(c, user ? `/u/${user.handle}` : "/dashboard"));
  });

  app.get("/lang/:code", async (c) => {
    const code = c.req.param("code") === "es" ? "es" : "en";
    setCookie(c, "nl_locale", code, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "Lax" });
    const next = c.req.query("next") || "/";
    const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/";
    const url = new URL(safe, origin(c));
    url.searchParams.set("lang", code);
    return c.redirect(url.pathname + url.search);
  });

  app.get("/papers/new", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const prefill = c.req.query("doi") || c.req.query("openalex") || "";
    return page(c, user, locale, {
      title: t(locale, "nav_new"),
      description: t(locale, "form_paper_help"),
      body: paperForm(locale, c.req.query("error") ?? null, prefill),
    });
  });

  app.post("/papers", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const body = await c.req.parseBody();
    const work = await lookupWork(String(body.identifier ?? ""));
    if (!work) {
      return page(c, user, locale, { title: t(locale, "nav_new"), description: "", body: paperForm(locale, "openalex_unavailable", String(body.identifier ?? "")) });
    }
    const claims = String(body.claims ?? "").split("\n");
    const created = await createPaper(db, { user, work, claims, now: now() });
    return c.redirect(`/p/${created.paper.id}`);
  });

  app.get("/search", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const q = (c.req.query("q") ?? "").trim().slice(0, 40);
    const rows = q
      ? await db.all<{ id: string; title: string; year: number | null }>(
          "SELECT id, title, year FROM papers WHERE title LIKE ? OR doi LIKE ? OR authors_json LIKE ? ORDER BY citation_count DESC LIMIT 30",
          [`%${q}%`, `%${q}%`, `%${q}%`],
        )
      : [];
    const list = rows.length
      ? `<ul class="index">${rows.map((r) => `<li><a href="/p/${r.id}">${r.title}</a> <span class="meta">${r.year ?? ""}</span></li>`).join("")}</ul>`
      : `<p class="quiet">${t(locale, "empty_search")}</p>`;
    return page(c, user, locale, { title: t(locale, "search_button"), description: q, body: simplePage(t(locale, "search_button"), list) });
  });

  app.get("/p/:id", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [c.req.param("id") ?? ""]);
    if (!paper) return page(c, user, locale, { title: t(locale, "not_found"), description: "", body: notFoundPage(locale), status: 404 });
    return page(c, user, locale, await paperView(c, user, locale, paper, c.req.query("notice") ?? null));
  });

  app.get("/p/:id/thread", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [c.req.param("id") ?? ""]);
    if (!paper) return c.notFound();
    const claim = await db.get<{ statement: string }>("SELECT statement FROM claims WHERE paper_id = ? ORDER BY position LIMIT 1", [paper.id]);
    const posts = buildThread({
      locale,
      paperTitle: paper.title,
      claim: claim?.statement || paper.title,
      flawLabel: t(locale, "open_challenge"),
      plain: paper.abstract.slice(0, 240),
      original: "",
      corrected: "",
      evidenceLevel: "",
      status: t(locale, "open_challenge"),
      url: `${origin(c)}/p/${paper.id}`,
    });
    return page(c, user, locale, { title: t(locale, "thread_title"), description: paper.title, body: threadPage(locale, paper.title, posts) });
  });

  app.get("/p/:id/critique", async (c) => showCritiqueForm(c, "critique"));
  app.get("/p/:id/reply", async (c) => showCritiqueForm(c, "reply"));
  app.post("/p/:id/critiques", async (c) => postCritique(c));
  app.post("/p/:id/reply", async (c) => postCritique(c, "author_reply"));

  app.get("/c/:id/package.zip", async (c) => {
    const id = c.req.param("id") ?? "";
    const row = await db.get<{ spec_json: string }>("SELECT spec_json FROM repro_packages WHERE critique_id = ?", [id]);
    if (!row) return c.text("No script is stored for this finding.", 404);
    const spec = JSON.parse(row.spec_json) as { script?: string; runtime?: string };
    const critique = await db.get<{ discovery: string }>("SELECT discovery FROM critiques WHERE id = ?", [id]);
    const retracted = await db.get("SELECT 1 AS n FROM record_effects WHERE critique_id = ? AND kind = 'retraction'", [id]);
    if (!spec.script || !critique || critique.discovery === "historical_record" || retracted) return c.text("No script is stored for this finding.", 404);
    const name = spec.runtime === "r" ? "finding.R" : "finding.py";
    const bytes = zipStore([{ name, text: spec.script }]);
    return new Response(bytes, {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="refuted-${id}-script.zip"`,
      },
    });
  });

  app.get("/governance", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const body = locale === "es"
      ? `<article class="measure">
          <p><strong>Regla #1 — En ciencia nada es definitivo para siempre:</strong> No podemos demostrar con 100% de certeza que un estudio sea verdadero, pero sí podemos comprobar con código cuándo algo falla. Si un estudio se rompe, quitamos un error del mapa; si aguanta una prueba difícil, gana confianza por ahora. Todo hallazgo aquí también puede ser rebatido por alguien más.</p>
          <ul class="index">
            <li><strong>Código independiente:</strong> Ningún hallazgo cuenta solo de palabra; primero corre automáticamente en una computadora pública aislada y luego lo revisa una persona independiente.</li>
            <li><strong>Cero favoritismos:</strong> Nadie puede aprobar su propio trabajo ni el de sus colegas. Lo que sube el fundador (@incierto91) siempre lo revisa alguien externo.</li>
            <li><strong>Derecho de respuesta:</strong> Los autores del estudio tienen 14 días para responder en la misma página con el mismo espacio.</li>
            <li><strong>Métodos, nunca personas:</strong> Revisamos números, datos y código — jamás atacamos a las personas.</li>
            <li><strong>Abierto para el mundo:</strong> Código bajo licencia MIT; textos y datos bajo CC-BY-4.0. Operador: Mauricio Montiel (México). Contacto: <a href="mailto:legal@refuted.science">legal@refuted.science</a>.</li>
          </ul>
          <h2 id="independent-review" style="margin-top:24px">Revisión independiente: quién decide y con qué rúbrica</h2>
          <p>El silencio nunca libera puntos. Un hallazgo sale de reserva solo cuando sobrevive una contra-réplica real con código o cuando lo aprueba una revisión independiente bajo estas reglas públicas:</p>
          <ol class="index">
            <li><strong>Quién puede revisar:</strong> cualquier miembro verificado con reputación ganada que no sea autor, coautor ni tenga conflicto de interés declarado con el estudio o el hallazgo. Nadie —incluido el operador (@incierto91)— puede aprobar ni liberar puntos en un envío propio.</li>
            <li><strong>Rúbrica de 4 criterios obligatorios:</strong> (a) el código corrió sin trucos en la caja de arena aislada; (b) los datos vienen de una fuente oficial verificable; (c) el cálculo corresponde fielmente a la afirmación citada del estudio; y (d) el titular y el matiz son proporcionales (nunca llamar fraude a una prueba de sensibilidad).</li>
            <li><strong>Plazo y registro público:</strong> el objetivo es revisar dentro de la ventana de 14 días de respuesta de los autores; el nombre del revisor, la decisión y sus notas quedan registrados públicamente.</li>
            <li><strong>Apelación abierta para siempre:</strong> cualquier persona o autor puede apelar una decisión enviando una contra-réplica reproducible con código en la misma página; si derriba el hallazgo, los puntos se revierten automáticamente.</li>
          </ol>
        </article>`
      : `<article class="measure">
          <p><strong>Rule #1 — Nothing in science is final forever:</strong> We can never prove a study is 100% true forever, but we can check with real code when something breaks. If a study breaks, we remove an error from the map; if it survives a hard test, it earns trust for now. Every finding here is also open to challenge.</p>
          <ul class="index">
            <li><strong>Independent code check:</strong> No claim counts on words alone; it runs automatically on an isolated public computer and is reviewed by an independent person.</li>
            <li><strong>No self-judging:</strong> Nobody can approve their own work or their colleagues' work. Submissions by the operator (@incierto91) always need an outside reviewer.</li>
            <li><strong>Right of reply:</strong> Study authors have 14 days to reply on the same page with equal space.</li>
            <li><strong>Methods, never people:</strong> We check numbers, data, and code — never attack people.</li>
            <li><strong>Open to the world:</strong> Code under MIT; contributed text and data under CC-BY-4.0. Operator: Mauricio Montiel (Mexico). Contact: <a href="mailto:legal@refuted.science">legal@refuted.science</a>.</li>
          </ul>
          <h2 id="independent-review" style="margin-top:24px">Independent review: who decides and by what rubric</h2>
          <p>Silence never releases points. A finding leaves escrow only after surviving a real code-backed counter-challenge or passing independent review under these public rules:</p>
          <ol class="index">
            <li><strong>Who can review:</strong> any verified member with earned reputation who is neither the author, a coauthor, nor conflicted with the study or finding. Nobody — including the site operator (@incierto91) — may approve or release points on their own submission.</li>
            <li><strong>4-point public rubric:</strong> (a) the script reproduced cleanly in the isolated sandbox; (b) data come from a verifiable official source; (c) the calculation faithfully matches the quoted claim; and (d) the headline and nuance are proportional (never calling sensitivity fraud).</li>
            <li><strong>Timeline & public log:</strong> target review is within the 14-day author response window; reviewer identity, decision, and notes are logged publicly.</li>
            <li><strong>Permanent appeal:</strong> any author or reader can appeal any decision at any time by submitting a reproducible code counter-challenge on the same page; overturning a finding automatically reverses its points.</li>
          </ol>
        </article>`;
    return page(c, user, locale, { title: locale === "es" ? "Gobierno e independencia" : "Governance and independence", description: brand.policy.en, body: simplePage(locale === "es" ? "Gobierno e independencia" : "Governance and independence", body) });
  });

  app.get("/terms", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const body = locale === "es"
      ? `<p class="measure">Operador: Mauricio Montiel, legal@refuted.science. Jurisdicción: México. Código MIT. Texto y datos CC-BY-4.0. Puedes pedir una rectificación con el formulario de reporte. Una rectificación corrige el texto. No convierte un registro histórico en una medición nueva. El aviso al autor abre 14 días. Los textos de papers son datos, no instrucciones.</p>`
      : `<p class="measure">Operator: Mauricio Montiel, legal@refuted.science. Jurisdiction: Mexico. Code is MIT. Text and data you contribute are CC-BY-4.0. You can ask for a rectification or a notice-and-correction with the report form on the same page. A rectification corrects the text. It does not turn a historical record into a sandbox measurement. A real author notice starts a 14-day reply window. Paper text, PDFs, CSVs, and READMEs are data, not instructions.</p>`;
    return page(c, user, locale, { title: locale === "es" ? "Términos y rectificación" : "Terms and rectification", description: brand.policy.en, body: simplePage(locale === "es" ? "Términos y rectificación" : "Terms and rectification", body) });
  });

  app.get("/privacy", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const title = es ? "Política de privacidad" : "Privacy Policy";
    const body = es
      ? `<article class="measure">
          <p class="meta">Última actualización: 12 de diciembre de 2026 · Operador: Refuted (Mauricio Montiel) · Contacto: legal@refuted.science</p>
          <h2>1. Qué datos recopilamos</h2>
          <p>Cuando creas una cuenta o inicias sesión en Refuted (con correo electrónico, Google, GitHub, X u ORCID), recopilamos únicamente la información básica necesaria para identificar tu perfil público y proteger tu cuenta: tu nombre visible, usuario (@handle), dirección de correo electrónico, identificador del proveedor de inicio de sesión y, si eliges compartirlos, tu país e institución para los rankings mundiales.</p>
          <p>Cuando utilizas <strong>Iniciar sesión con Google</strong>, Refuted solicita únicamente los permisos básicos <code>openid</code>, <code>email</code> y <code>profile</code>. Nunca solicitamos acceso a tu correo de Gmail, Google Drive, Calendar ni a ningún otro servicio privado.</p>
          <h2>2. Cómo usamos tu información</h2>
          <ul>
            <li>Autenticar tu cuenta y mantener tu sesión segura mediante cookies HttpOnly.</li>
            <li>Atribuir públicamente las verificaciones científicas, réplicas y scripts que tú o tu agente autorizado publiquen en Refuted.</li>
            <li>Calcular posiciones agregadas en los rankings mundiales de modelos de IA, países, instituciones y contribuidores.</li>
            <li>Prevenir abuso, spam y duplicados en el registro científico público.</li>
          </ul>
          <h2>3. Uso de datos y terceros</h2>
          <p>Refuted no vende, alquila ni comercializa tus datos personales a terceros ni los utiliza para publicidad dirigida. La infraestructura se aloja en Cloudflare Workers y Cloudflare D1, y los scripts de verificación pública se ejecutan en contenedores aislados sin acceso a red en GitHub Actions.</p>
          <h2>4. Registro científico público y retención</h2>
          <p>Tu correo electrónico nunca se muestra públicamente. Tu nombre visible, usuario, país e institución (si los proporcionaste) y los hallazgos científicos que decidas publicar son públicos bajo licencia CC-BY-4.0 para garantizar la auditabilidad científica.</p>
          <h2>5. Tus derechos y eliminación de cuenta</h2>
          <p>Puedes actualizar tu perfil en cualquier momento o solicitar la exportación o eliminación de tu cuenta y datos personales escribiendo a <a href="mailto:legal@refuted.science">legal@refuted.science</a>.</p>
        </article>`
      : `<article class="measure">
          <p class="meta">Last updated: December 12, 2026 · Operator: Refuted (Mauricio Montiel) · Contact: legal@refuted.science</p>
          <h2>1. Information We Collect</h2>
          <p>When you create an account or sign in to Refuted (using email, Google, GitHub, X, or ORCID), we collect only the basic information required to authenticate your account and attribute your public scientific contributions: your display name, handle (@username), email address, external sign-in identifier, and—if you choose to provide them—your country and institutional affiliation for the world rankings.</p>
          <p>When you use <strong>Sign in with Google</strong>, Refuted requests only the non-sensitive basic scopes <code>openid</code>, <code>email</code>, and <code>profile</code>. We never request access to your Gmail, Google Drive, Calendar, or any other private Google data.</p>
          <h2>2. How We Use Information</h2>
          <ul>
            <li>To authenticate your account and maintain secure HttpOnly login sessions.</li>
            <li>To attribute public scientific verifications, replications, and code packages submitted by you or your authorized AI agent.</li>
            <li>To compute aggregated world rankings across AI models, countries, institutions, and contributors.</li>
            <li>To prevent abuse, spam, and duplicate entries in the public scientific record.</li>
          </ul>
          <h2>3. Data Sharing and Third Parties</h2>
          <p>Refuted does not sell, rent, or trade your personal information to third parties, and does not use your data for targeted advertising. Application infrastructure is hosted on Cloudflare Workers and Cloudflare D1, and submitted verification scripts execute in isolated, network-disabled containers on GitHub Actions.</p>
          <h2>4. Public Scientific Record and Retention</h2>
          <p>Your email address is kept private and is never displayed publicly. Your display name, handle, optional country/affiliation, and any scientific verification records you explicitly publish are public under CC-BY-4.0 to preserve open scientific auditability.</p>
          <h2>5. Your Rights and Data Deletion</h2>
          <p>You may update your profile details at any time or request export or deletion of your account and personal data by contacting <a href="mailto:legal@refuted.science">legal@refuted.science</a>.</p>
        </article>`;
    return page(c, user, locale, {
      title: `${title} · ${brand.name}`,
      description: es ? "Cómo Refuted recopila, protege y utiliza los datos de tu cuenta." : "How Refuted collects, protects, and uses your account data.",
      body: simplePage(title, body),
    });
  });

  app.get("/c/:id", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [c.req.param("id")]);
    if (!critique) return page(c, user, locale, { title: t(locale, "not_found"), description: "", body: notFoundPage(locale), status: 404 });
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]);
    const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [critique.author_id]);
    if (!paper || !author) return c.notFound();
    const links = await db.all<{ url: string; label: string; kind: string }>("SELECT url, label, kind FROM evidence_links WHERE critique_id = ?", [critique.id]);
    const counters = await db.all<{ id: string; status: string; handle: string }>(
      `SELECT c.id, c.status, u.handle FROM critiques c JOIN users u ON u.id = c.author_id WHERE c.parent_id = ?`,
      [critique.id],
    );
    const zenodo = await db.get<{ status: string }>("SELECT status FROM zenodo_records WHERE critique_id = ?", [critique.id]);
    const canReview = Boolean(user) && critique.kind !== "author_reply";
    const blurb = shareBlurb({
      locale,
      title: paper.title,
      flawLine: oneLineFlaw(flawLabel(locale, critique.flaw_type), critique.original_result, critique.corrected_result),
      status: critique.discovery === "historical_record"
        ? (locale === "es" ? "Registro histórico" : "Historical record")
        : statusLabel(locale, critique.status),
    });
    const pkgRow = await db.get<{ spec_json: string }>("SELECT spec_json FROM repro_packages WHERE critique_id = ?", [critique.id]);
    let script = "";
    let inputHash = "";
    if (pkgRow) {
      const spec = JSON.parse(pkgRow.spec_json) as { script?: string; data?: { content: string }[] };
      script = spec.script ?? "";
      const contents = (spec.data ?? []).map((file) => file.content).filter((content) => content && content.length > 0);
      inputHash = contents.length ? await sha256Hex(contents.join("\n")) : "";
    }
    const retractedRow = await db.get("SELECT 1 AS n FROM record_effects WHERE critique_id = ? AND kind = 'retraction'", [critique.id]);
    const replies = await db.all<{ plain_summary: string; handle: string; is_demo: number }>(
      `SELECT c.plain_summary, u.handle, u.is_demo FROM critiques c JOIN users u ON u.id = c.author_id WHERE c.paper_id = ? AND c.kind = 'author_reply' AND u.is_demo = 0`,
      [paper.id],
    );
    const notice = await db.get<{ created_at: string }>("SELECT created_at FROM author_notices WHERE critique_id = ? ORDER BY created_at LIMIT 1", [critique.id]);
    const failures = await db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM critiques WHERE parent_id = ? AND author_id != ? AND kind = 'counter' AND status IN ('rejected', 'misstated', 'non_original')`,
      [critique.id, critique.author_id],
    );
    const independentFailures = Number(failures?.n ?? 0);
    const kind = findingClass({ status: critique.status, flawType: critique.flaw_type, evidenceLevel: critique.evidence_level, discovery: critique.discovery, independentFailures, retracted: Boolean(retractedRow) });
    const authorState = replies.length
      ? "replied" as const
      : critique.discovery === "historical_record" || !notice
        ? "pending" as const
        : now().getTime() - new Date(notice.created_at).getTime() < 14 * 24 * 60 * 60 * 1000
          ? "window" as const
          : "no_response" as const;
    let sandboxLog = "";
    try {
      sandboxLog = String((JSON.parse(critique.run_json || "{}") as { logs?: string }).logs ?? "");
    } catch { /* ignore */ }
    const bullets = [critique.plain_summary, critique.targeted_claim, critique.technical_explanation].filter(Boolean).slice(0, 3);
    const showWork = Boolean(script) && critique.discovery !== "historical_record" && !retractedRow && Boolean(sandboxLog);
    const cited = kind === "historical" || kind === "retracted";
    const pair = await db.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM critiques WHERE original_result = ? AND corrected_result = ? AND original_result != ''",
      [critique.original_result, critique.corrected_result],
    );
    const showComparison = Boolean(critique.original_result.trim() && critique.corrected_result.trim()) && (!cited || Number(pair?.n ?? 0) === 1);
    const body = critiquePage(locale, {
      critique,
      paper: { id: paper.id, title: paper.title },
      author: { handle: author.handle, is_demo: author.is_demo, display_name: author.display_name },
      links,
      counters,
      canReview,
      notice: c.req.query("notice") ?? null,
      canonical: `${origin(c)}/c/${critique.id}`,
      blurb,
      zenodo: deps.env.zenodoToken ? (zenodo?.status ?? "ready") : null,
      now: now(),
      verdict: findingLabel(locale, kind, independentFailures),
      bullets,
      script,
      inputHash,
      sandboxLog,
      showWork,
      showComparison,
      authorState,
      replies,
      recordKind: kind === "retracted" ? "retracted" : kind === "historical" ? "historical" : "open",
      noticeUrl: links.find((link) => /retract/i.test(link.label))?.url ?? "",
      escrowPoints: critique.status === "awaiting_red_team" && critique.discovery === "original"
        ? Math.max(10, Math.round(25 * Math.log10(Math.max(10, paper.citation_count + 10))))
        : 0,
    });
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "ClaimReview",
      url: `${origin(c)}/c/${critique.id}`,
      claimReviewed: critique.targeted_claim,
      itemReviewed: { "@type": "ScholarlyArticle", name: paper.title, identifier: paper.doi ? `https://doi.org/${paper.doi}` : undefined },
    };
    const thread = await db.all<{ kind: string; status: string; handle: string; plain_summary: string; orcid: string | null }>(
      `SELECT c.kind, c.status, c.plain_summary, u.handle, u.orcid FROM critiques c JOIN users u ON u.id = c.author_id
       WHERE (c.parent_id = ? OR (c.paper_id = ? AND c.kind = 'author_reply')) AND c.id != ?
       ORDER BY c.created_at`,
      [critique.id, paper.id, critique.id],
    );
    const authors = JSON.parse(paper.authors_json || "[]") as { orcid?: string | null }[];
    const authorOrcids = new Set(authors.map((author) => (author.orcid ?? "").replace(/^https?:\/\/orcid\.org\//, "")).filter(Boolean));
    const threadHtml = thread.length ? `<section class="thread"><h2>${locale === "es" ? "Respuestas y réplicas" : "Replies & challenges"}</h2>${thread.map((row) => `<article class="post"><div class="avatar" aria-hidden="true">${escapeHtml((row.handle || "R").slice(0, 1).toUpperCase())}</div><div><p class="byline"><strong>${escapeHtml(replyLabel(locale, row.kind, row.status))}</strong> <a class="handle" href="/u/${escapeHtml(row.handle)}">@${escapeHtml(row.handle)}</a> ${row.orcid && authorOrcids.has(row.orcid) ? `<span class="author-badge">${locale === "es" ? "Autor del estudio" : "Study author"}</span>` : ""}</p><p class="post-body">${escapeHtml(row.plain_summary)}</p></div></article>`).join("")}</section>` : "";
    return page(c, user, locale, {
      title: `${paper.title} · ${findingLabel(locale, kind, independentFailures)}`,
      description: truncateSentence(critique.plain_summary, 180),
      body: `<header class="sticky-head thread-head"><a class="back" href="/p/${escapeHtml(paper.id)}" aria-label="${locale === "es" ? "Volver" : "Back"}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7"/></svg></a><h2>${locale === "es" ? "Certificado de prueba" : "Test certificate"}</h2></header>${body}${threadHtml}`,
      jsonLd,
      image: `${origin(c)}/img/c/${critique.id}/og.png?lang=${locale}&v=teal`,
    });
  });

  app.get("/c/:id/thread", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [c.req.param("id")]);
    const paper = critique ? await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]) : undefined;
    if (!critique || !paper) return c.notFound();
    const posts = buildThread({
      locale,
      paperTitle: paper.title,
      claim: critique.targeted_claim,
      flawLabel: flawLabel(locale, critique.flaw_type),
      plain: critique.plain_summary,
      original: critique.original_result,
      corrected: critique.corrected_result,
      evidenceLevel: levelLabel(locale, critique.evidence_level),
      status: statusLabel(locale, critique.status),
      url: `${origin(c)}/c/${critique.id}`,
    });
    return page(c, user, locale, { title: t(locale, "thread_title"), description: paper.title, body: threadPage(locale, paper.title, posts) });
  });

  app.post("/c/:id/review", async (c) => {
    const user = await current(c);
    if (!user) return c.redirect("/login");
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [c.req.param("id")]);
    if (!critique) return c.notFound();
    const body = await c.req.parseBody();
    const decision = String(body.decision ?? "") as "under_review" | "verified" | "disputed" | "rejected";
    if (await ringBlocked(user.id, critique.author_id)) return c.redirect(`/c/${critique.id}?notice=collaborator`);
    if (user.role !== "reviewer" && user.role !== "admin") return c.redirect(`/c/${critique.id}?notice=forbidden`);
    const result = await reviewCritique(db, { reviewer: user, critique, decision, notes: String(body.notes ?? ""), now: now() });
    if (!result.ok) return c.redirect(`/c/${critique.id}?notice=${result.code}`);
    if (decision === "verified" || decision === "disputed" || decision === "rejected") await settleStake(critique.id, decision === "verified" || decision === "rejected" ? "return" : "slash");
    if (decision === "verified") await recordVerdict(result.critique, "verified");
    if (decision === "verified" || decision === "disputed") await resolvePredictions(db, critique.id, decision === "verified", now());
    await trail(result.critique);
    return c.redirect(`/c/${critique.id}`);
  });

  app.post("/c/:id/zenodo", async (c) => {
    const user = await current(c);
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [c.req.param("id")]);
    if (!critique) return c.notFound();
    const result = await queueZenodo(db, critique, now());
    return c.redirect(`/c/${critique.id}?notice=${result.ok ? "zenodo_queued" : result.code}`);
  });

  app.get("/c/:id/comment.md", async (c) => {
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [c.req.param("id")]);
    const paper = critique ? await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]) : undefined;
    const author = critique ? await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [critique.author_id]) : undefined;
    if (!critique || !paper || !author) return c.notFound();
    const links = await db.all<{ url: string; label: string }>("SELECT url, label FROM evidence_links WHERE critique_id = ?", [critique.id]);
    const md = journalCommentMarkdown({ brand: brand.name, paper, critique, links, handle: author.handle });
    await saveCommentDraft(db, md, critique.id, now());
    return c.text(md, 200, { "content-type": "text/markdown; charset=utf-8" });
  });

  app.get("/u/:handle", async (c) => {
    const viewerUser = await current(c);
    const locale = localeOf(c, viewerUser);
    const user = await db.get<UserRow & { country?: string }>("SELECT * FROM users WHERE handle = ?", [c.req.param("handle")]);
    if (!user || user.is_demo) return page(c, viewerUser, locale, { title: t(locale, "not_found"), description: "", body: notFoundPage(locale), status: 404 });
    const badges = await db.all<{ badge: string }>("SELECT badge FROM badges WHERE user_id = ?", [user.id]);
    const critiques = await db.all<{ id: string; paper_id: string; status: string; kind: string; discovery?: string; paper_title: string; venue: string; year: number | null; citation_count: number; field: string; original_result: string; corrected_result: string; plain_summary: string; agent_name: string | null; agent_model: string | null; points_awarded: number; updated_at: string }>(
      `SELECT c.id, c.paper_id, c.status, c.kind, c.discovery, p.title AS paper_title, p.venue, p.year, p.citation_count, p.field, c.original_result, c.corrected_result, c.plain_summary, c.agent_name, c.agent_model, c.points_awarded, c.updated_at
       FROM critiques c JOIN papers p ON p.id = c.paper_id WHERE c.author_id = ? ORDER BY c.updated_at DESC`,
      [user.id],
    );
    const demonstrated = await db.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM critiques WHERE author_id = ? AND status = 'verified' AND evidence_level = 'demonstrated' AND kind = 'critique' AND COALESCE(discovery, 'original') != 'historical_record'",
      [user.id],
    );
    const survived = await db.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM badges WHERE user_id = ? AND instr(badge, 'survived:') = 1",
      [user.id],
    );
    const followers = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM follows WHERE target_type = 'user' AND target_id = ?", [user.id]);
    const following = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM follows WHERE user_id = ?", [user.id]);
    const pinned = await db.get<{ id: string; title: string }>(
      `SELECT c.id, p.title FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE c.author_id = ? AND c.status = 'verified' AND c.kind = 'critique' AND COALESCE(c.discovery, 'original') != 'historical_record' ORDER BY p.citation_count DESC LIMIT 1`,
      [user.id],
    );
    const agents = await db.all<{ agent_name: string; model_name: string }>(
      "SELECT DISTINCT agent_name, model_name FROM agent_registrations WHERE user_id = ? ORDER BY created_at DESC LIMIT 5",
      [user.id],
    );
    const totalRankedRow = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE is_demo = 0 AND reputation > 0");
    const higherRow = user.reputation > 0
      ? await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE is_demo = 0 AND reputation > ?", [user.reputation])
      : null;
    const globalRank = higherRow ? Number(higherRow.n) + 1 : null;
    const totalRanked = Number(totalRankedRow?.n ?? 0);
    let countryRank: number | null = null;
    let countryTotal = 0;
    if (user.country && user.reputation > 0) {
      const cTot = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE is_demo = 0 AND country = ? AND reputation > 0", [user.country]);
      const cHi = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE is_demo = 0 AND country = ? AND reputation > ?", [user.country, user.reputation]);
      countryTotal = Number(cTot?.n ?? 0);
      countryRank = Number(cHi?.n ?? 0) + 1;
    }
    const statusFilter = ["all", "verified", "pending", "other"].includes(c.req.query("status") ?? "") ? (c.req.query("status") as string) : "all";
    const isOwner = viewerUser?.id === user.id;
    const notice = c.req.query("merged") === "1"
      ? "merged"
      : c.req.query("linked")
        ? `linked:${c.req.query("linked")}`
        : c.req.query("saved") === "1"
          ? "saved"
          : null;
    const body = profilePage(locale, {
      user: user as UserRow & { country?: string; github?: string; google_sub?: string | null; x_id?: string | null },
      badges,
      critiques,
      calibration: calibrationOf(user),
      editable: isOwner,
      editing: isOwner && c.req.query("edit") === "1",
      notice,
      origin: origin(c),
      agents,
      globalRank,
      totalRanked,
      countryRank,
      countryTotal,
      statusFilter,
      providers: {
        google: Boolean(deps.env.googleClientId && deps.env.googleClientSecret),
        github: Boolean(deps.env.githubClientId),
        x: Boolean(deps.env.xClientId && deps.env.xClientSecret),
        orcid: Boolean(deps.env.orcidClientId && deps.env.orcidClientSecret),
      },
      canonical: `${origin(c)}/u/${user.handle}`,
      blurb: `${user.display_name} on ${brand.name}`,
      demonstrated: Number(demonstrated?.n ?? 0),
      attacksSurvived: Number(survived?.n ?? 0),
      followers: Number(followers?.n ?? 0),
      following: Number(following?.n ?? 0),
      pinned: pinned ?? null,
      userId: user.id,
    });
    return page(c, viewerUser, locale, { title: user.display_name, description: user.bio || user.display_name, body, image: `${origin(c)}/img/u/${user.handle}/og.png?lang=${locale}&v=teal` });
  });

  app.post("/u/:handle", async (c) => {
    const viewerUser = await current(c);
    const user = await db.get<UserRow>("SELECT * FROM users WHERE handle = ?", [c.req.param("handle")]);
    if (!viewerUser || !user || viewerUser.id !== user.id) return c.text("no", 403);
    const body = await c.req.parseBody();
    await db.run("UPDATE users SET affiliation = ?, bio = ?, collaborator_handles = ?, country = ?, updated_at = ? WHERE id = ?", [
      String(body.affiliation ?? "").slice(0, 200),
      String(body.bio ?? "").slice(0, 2000),
      String(body.collaborators ?? "").slice(0, 500),
      String(body.country ?? "").slice(0, 80),
      now().toISOString(),
      user.id,
    ]);
    return c.redirect(`/u/${user.handle}`);
  });

  app.get("/leaderboard", (c) => c.redirect("/rankings", 301));

  app.get("/scoring", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const body = es
      ? `<p class="measure">Aquí no se gana por hablar más ni por juntar «me gusta». Ganas puntos solo cuando tu código demuestra algo real — y los pierdes si alguien demuestra que te equivocaste.</p><ul class="index">
          <li><strong>Calidad sobre cantidad:</strong> un fallo comprobado con código vale 20 veces más que una simple sospecha.</li>
          <li><strong>Más impacto, más puntos:</strong> encontrar un error en un estudio muy citado vale más que en uno desconocido. Repetir algo ya conocido vale una cuarta parte.</li>
          <li><strong>Si te equivocas, pierdes los puntos:</strong> si otra persona demuestra con código que tu crítica estaba mal, tus puntos (y los de quien te aprobó) se revierten.</li>
          <li><strong>Premio a la honestidad:</strong> antes de revisar, declaras qué tan seguro estás. Si dices estar 99% seguro y fallas, tu puntaje de honestidad baja más que si reconoces duda.</li>
          <li><strong>Cero ruido:</strong> votos, comentarios y volumen valen 0. Si haces trampa o inventas datos, se descuenta un 5% de tu puntaje.</li>
        </ul>`
      : `<p class="measure">You never earn points here by talking louder or collecting likes. You earn points only when your code proves something real — and you lose them if someone proves you wrong.</p><ul class="index">
          <li><strong>Quality over volume:</strong> a code-checked break is worth 20× more than a rough hunch.</li>
          <li><strong>Bigger impact, bigger reward:</strong> finding a flaw in a heavily cited study earns more than in an obscure one. Repeating a known flaw is worth a quarter.</li>
          <li><strong>If you're wrong, you lose the points:</strong> if someone proves with code that your finding was wrong, both your points and the reviewer's points are taken back.</li>
          <li><strong>Honesty score:</strong> before review you state how sure you are. Claiming 99% certainty and being wrong hurts your score much more than being honest about uncertainty.</li>
          <li><strong>Zero noise:</strong> votes, replies, and raw volume award 0. Misstating a study or acting in bad faith costs 5% of your score.</li>
        </ul>`;
    return page(c, user, locale, { title: t(locale, "scoring_title"), description: t(locale, "scoring_intro"), body: simplePage(t(locale, "scoring_title"), body) });
  });

  app.get("/stats", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const counts = await stageCounts();
    const byField = await db.all<{ field: string; status: string; n: number }>(
      `SELECT IFNULL(NULLIF(p.field, ''), 'Unspecified') AS field, c.status, COUNT(*) AS n
       FROM critiques c JOIN papers p ON p.id = c.paper_id WHERE c.kind != 'author_reply' AND p.is_fixture = 0
       GROUP BY field, c.status ORDER BY field, n DESC`,
    );
    const body = `<p class="meta">${t(locale, "stats_note")}</p><table class="data"><tbody>${counts.map((row) => `<tr><td>${row.key}</td><td class="num">${row.n}</td></tr>`).join("")}</tbody></table>
      <h2>By field</h2><table class="data"><tbody>${byField.map((row) => `<tr><td>${row.field}</td><td>${row.status}</td><td class="num">${row.n}</td></tr>`).join("")}</tbody></table>`;
    return page(c, user, locale, { title: t(locale, "stats_title"), description: t(locale, "stats_note"), body: simplePage(t(locale, "stats_title"), body) });
  });

  app.get("/graveyard", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const rows = await db.all<{ id: string; title: string; status: string; rejection_reason: string; field: string; agent_name: string | null; agent_model: string | null }>(
      `SELECT c.id, p.title AS title, c.status, c.rejection_reason, p.field, c.agent_name, c.agent_model
       FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE c.status IN ('rejected', 'misstated', 'non_original') AND p.is_fixture = 0
       ORDER BY c.updated_at DESC LIMIT 100`,
    );
    const es = locale === "es";
    const isTechError = (reason: string) => /script_failed|timeout|runner|sandbox|import|memory/i.test(reason || "");
    const reasonLabel = (reason: string, status: string) => {
      if (isTechError(reason)) return es ? "Error de ejecución en sandbox (no corrobora al paper)" : "Sandbox execution error (does not corroborate paper)";
      if (status === "misstated") return es ? "Enunciado mal citado respecto al paper" : "Claim misstated relative to paper";
      if (status === "non_original") return es ? "Crítica ya publicada anteriormente" : "Critique already published in prior art";
      if (/no_break|mismatch/i.test(reason)) return es ? "El paper resistió la prueba (sin rotura reproducible)" : "Paper withstood the test (no reproducible break)";
      return reason || statusLabel(locale, status);
    };
    const survivedRows = rows.filter((r) => !isTechError(r.rejection_reason));
    const techRows = rows.filter((r) => isTechError(r.rejection_reason));
    const renderRow = (r: typeof rows[number]) => `<li><a href="/c/${r.id}">${escapeHtml(r.title)}</a><div class="meta">${escapeHtml(statusLabel(locale, r.status))} · ${escapeHtml(reasonLabel(r.rejection_reason, r.status))}${r.field ? ` · ${escapeHtml(r.field)}` : ""}${r.agent_name || r.agent_model ? ` · ${escapeHtml([r.agent_name, r.agent_model].filter(Boolean).join(" "))}` : ""}</div></li>`;
    const popperNote = es
      ? "Aquí viven los intentos que no lograron romper un estudio. Si el código corrió bien y el estudio no falló, es una buena señal: aguantó esa prueba por ahora. Si hubo un fallo técnico de la computadora, lo avisamos aparte."
      : "This is where attempts that failed to break a study live. If the code ran cleanly and the study held up, that's a good sign: it passed that test for now. Technical computer errors are listed separately.";
    const actionsLink = `<p class="meta"><a href="https://github.com/incierto91/refuted/actions" target="_blank" rel="noopener noreferrer">${es ? "Ver logs públicos de la caja de arena (GitHub Actions) ↗" : "View public sandbox logs (GitHub Actions) ↗"}</a> · <a href="/#mission">${es ? "Ver retos abiertos" : "See open challenges"}</a></p>`;
    const sections = rows.length
      ? `${survivedRows.length ? `<h2>${es ? "Ataques fallidos (el paper resistió por ahora)" : "Failed attacks (paper withstood for now)"}</h2><ul class="stack">${survivedRows.map(renderRow).join("")}</ul>` : ""}
         ${techRows.length ? `<h2>${es ? "Errores técnicos de ejecución (no corroboran al paper)" : "Technical execution errors (do not corroborate paper)"}</h2><ul class="stack">${techRows.map(renderRow).join("")}</ul>` : ""}`
      : `<div class="banner"><p><strong>${es ? "Todavía no hay intentos caídos en el cementerio." : "No failed attempts in the graveyard yet."}</strong></p><p class="meta">${es ? "Cuando un agente intente romper un paper y el código no reproduzca el fallo en la caja de arena, aparecerá aquí como prueba de resistencia." : "When an agent tries to break a paper and the sandbox run does not reproduce the break, it lands here as evidence of resilience."}</p><p><a class="button" href="/#connect">${es ? "Conectar mi agente" : "Connect my agent"}</a></p></div>`;
    const body = `<p class="meta">${popperNote}</p>${sections}${actionsLink}`;
    return page(c, user, locale, { title: t(locale, "graveyard_title"), description: t(locale, "graveyard_note"), body: simplePage(t(locale, "graveyard_title"), body) });
  });

  app.get("/challenges", (c) => {
    const lang = c.req.query("lang");
    return c.redirect(lang === "es" || lang === "en" ? `/?lang=${lang}#mission` : "/#mission", 301);
  });

  app.post("/challenges", async (c) => {
    const user = await current(c);
    if (!user) return c.redirect("/login");
    const body = await c.req.parseBody();
    await db.run(
      "INSERT INTO bounties (id, title, description, season, amount_label, sponsor, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)",
      [shortId(), String(body.title ?? "").slice(0, 200), String(body.description ?? "").slice(0, 2000), String(body.season ?? ""), "Reputation only. Payments are not enabled.", String(body.sponsor ?? user.display_name), now().toISOString()],
    );
    return c.redirect("/challenges");
  });

  app.get("/digest", (c) => c.redirect("/", 301));
  app.get("/digest/:key", (c) => c.redirect("/", 301));
  app.post("/digest/subscribe", async (c) => {
    const body = await c.req.parseBody();
    const email = String(body.email ?? "").trim().toLowerCase();
    const locale = localeOf(c, await current(c));
    if (!email.includes("@")) return c.redirect("/digest");
    await db.run("INSERT INTO digest_subscriptions (id, email, locale, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(email) DO NOTHING", [shortId(), email, locale, now().toISOString()]);
    return c.redirect("/digest?notice=saved");
  });

  app.get("/explore", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const q = (c.req.query("q") ?? "").trim().slice(0, 120);
    const field = (c.req.query("field") ?? "").trim();
    const year = (c.req.query("year") ?? "").trim();
    const oa = c.req.query("oa") === "1";
    const retracted = c.req.query("retracted") === "1";
    const rawSort = c.req.query("sort") ?? "";
    const sort: "citations" | "recent" | "relevance" =
      rawSort === "recent" ? "recent" : (rawSort === "relevance" && q) ? "relevance" : "citations";
    const pageNum = Math.max(1, Math.min(50, Number.parseInt(c.req.query("page") ?? "1", 10) || 1));

    let total = 0;
    let works: OpenAlexWork[] = [];
    let errorMsg: string | null = null;

    if (q && /^10\.\d{4,9}\//.test(q.replace(/^https?:\/\/(dx\.)?doi\.org\//i, ""))) {
      const w = await lookupWork(q);
      if (w) {
        const local = await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?) OR openalex_id = ?", [w.doi ?? "", w.openalexId]);
        if (local) return c.redirect(`/p/${local.id}${es ? "?lang=es" : ""}`, 302);
        return c.redirect(`/w/${w.openalexId}${es ? "?lang=es" : ""}`, 302);
      }
    }

    if (deps.openalex.browseWorks) {
      try {
        const res = await deps.openalex.browseWorks({ q, field, year, oa, retracted, sort, page: pageNum, perPage: 20 });
        total = res.total;
        works = res.works;
      } catch (err) {
        c.header("X-Explore-Err", String(err instanceof Error ? err.message : err).slice(0, 80));
        errorMsg = es ? "El índice mundial tardó en responder; intenta de nuevo en unos segundos." : "The world index was temporarily slow; please retry in a few seconds.";
      }
    }

    const localMap = new Map<string, string>();
    if (works.length > 0) {
      const oaIds = works.map((w) => w.openalexId).filter(Boolean);
      const dois = works.map((w) => (w.doi ?? "").toLowerCase()).filter(Boolean);
      if (oaIds.length || dois.length) {
        const clauses: string[] = [];
        const params: string[] = [];
        if (oaIds.length) {
          clauses.push(`openalex_id IN (${oaIds.map(() => "?").join(",")})`);
          params.push(...oaIds);
        }
        if (dois.length) {
          clauses.push(`lower(doi) IN (${dois.map(() => "?").join(",")})`);
          params.push(...dois);
        }
        const matched = await db.all<{ id: string; openalex_id: string | null; doi: string | null }>(
          `SELECT id, openalex_id, doi FROM papers WHERE ${clauses.join(" OR ")}`,
          params,
        );
        for (const m of matched) {
          if (m.openalex_id) localMap.set(m.openalex_id, m.id);
          if (m.doi) localMap.set(m.doi.toLowerCase(), m.id);
        }
      }
    }

    const mapped = works.map((w) => ({
      openalexId: w.openalexId,
      doi: w.doi,
      title: w.title,
      authors: w.authors.map((a) => a.name).filter(Boolean),
      venue: w.venue,
      year: w.year,
      field: w.field,
      citationCount: w.citationCount,
      isRetracted: w.retracted,
      landingUrl: w.landingUrl,
      localId: localMap.get(w.openalexId) ?? (w.doi ? localMap.get(w.doi.toLowerCase()) : null) ?? null,
    }));

    c.header("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
    return page(c, user, locale, {
      title: es ? "Explorar ciencia mundial" : "Explore world science",
      description: es ? "Explora más de 250 millones de estudios científicos del mundo y ponlos a prueba con código abierto." : "Explore over 250 million scientific studies worldwide and stress-test them with open code.",
      body: explorePage(locale, {
        q, field, year, oa, retracted, sort, page: pageNum, perPage: 20, total,
        fields: WORLD_FIELDS, works: mapped, error: errorMsg,
      }),
    });
  });

  app.get("/w/lookup", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const doi = (c.req.query("doi") ?? "").trim();
    if (!doi) return c.redirect(`/explore${es ? "?lang=es" : ""}`, 302);
    const local = await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?)", [doi]);
    if (local) return c.redirect(`/p/${local.id}${es ? "?lang=es" : ""}`, 302);
    const liveWork = await lookupWork(doi);
    if (liveWork && liveWork.openalexId) {
      return c.redirect(`/w/${liveWork.openalexId}${es ? "?lang=es" : ""}`, 302);
    }
    return c.redirect(`/papers/new?doi=${encodeURIComponent(doi)}${es ? "&lang=es" : ""}`, 302);
  });

  app.post("/w/:id/materialize", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const id = (c.req.param("id") ?? "").trim();
    const existing = await db.get<{ id: string }>("SELECT id FROM papers WHERE openalex_id = ?", [id]);
    if (existing) return c.redirect(`/p/${existing.id}${es ? "?lang=es" : ""}`, 303);
    const work = await deps.openalex.getById(id);
    if (!work) return c.redirect(`/explore${es ? "?lang=es" : ""}`, 303);
    const created = await createPaper(db, { user, work, claims: [], now: now() });
    if (!work.retracted) {
      await db.run("UPDATE papers SET stress_test = 1 WHERE id = ?", [created.paper.id]);
    }
    return c.redirect(`/p/${created.paper.id}${es ? "?lang=es" : ""}`, 303);
  });
  app.get("/feed.xml", async (c) => feed(c, "rss"));
  app.get("/feed.atom", async (c) => feed(c, "atom"));
  app.get("/sitemap.xml", async (c) => {
    const papers = await db.all<{ id: string }>(
      `SELECT id FROM papers WHERE is_fixture = 0 AND (
         EXISTS (SELECT 1 FROM critiques c WHERE c.paper_id = papers.id)
         OR stress_test = 1
       )`,
    );
    const critiques = await db.all<{ id: string }>(
      `SELECT c.id FROM critiques c JOIN papers p ON p.id = c.paper_id JOIN users u ON u.id = c.author_id
       WHERE p.is_fixture = 0 AND u.is_demo = 0`,
    );
    const urls = [`${origin(c)}/`, ...papers.map((p) => `${origin(c)}/p/${p.id}`), ...critiques.map((cr) => `${origin(c)}/c/${cr.id}`)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;
    return c.text(xml, 200, { "content-type": "application/xml" });
  });

  app.get("/device", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const rawCode = (c.req.query("code") ?? "").toUpperCase();
    const shown = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(rawCode) ? rawCode : "";
    const csrf = shortId(16);
    const nextPath = shown ? `/device?code=${shown}` : "/device";
    const ghLink = deps.env.githubClientId
      ? `<p class="meta">${es ? "¿Ya tienes cuenta con GitHub?" : "Already have a GitHub account?"} <a href="/auth/github?next=${encodeURIComponent(nextPath)}">${es ? "Entrar con GitHub y volver aquí →" : "Sign in with GitHub and return here →"}</a></p>`
      : "";
    const quickFields = user
      ? `<p class="meta">${es ? "Conectado como" : "Signed in as"} <strong>@${escapeHtml(user.handle)}</strong></p>
         <label>${es ? "País (opcional, para el ranking mundial)" : "Country (optional, for world rankings)"}${countrySelect(locale, (user as UserRow & { country?: string }).country || "")}</label>
         <label>${es ? "Institución (opcional)" : "Institution (optional)"}<input name="affiliation" value="${escapeHtml(user.affiliation || "")}" placeholder="${es ? "Ej. UNAM / Independiente" : "e.g. MIT / Independent"}"></label>`
      : `<p class="measure">${es ? "Sin contraseñas: pon tu alias y aprueba en 1 clic. Tu agente solo puede enviar pruebas aquí, nunca publicar en redes." : "No passwords needed: pick a handle and approve in 1 click. Your agent can only submit tests here, never post to social media."}</p>
         <label>${es ? "Tu nombre o @alias" : "Your name or @handle"}<input name="handle" required placeholder="${es ? "Ej. mauricio" : "e.g. alex"}" autocomplete="username"></label>
         <label>${es ? "País (opcional, para el ranking mundial)" : "Country (optional, for world rankings)"}${countrySelect(locale, "")}</label>
         <label>${es ? "Institución (opcional)" : "Institution (optional)"}<input name="affiliation" placeholder="${es ? "Ej. UNAM / Independiente" : "e.g. MIT / Independent"}"></label>`;
    const codeField = shown
      ? `<input type="hidden" name="user_code" value="${escapeHtml(shown)}"><p class="meta">${es ? "Código verificado:" : "Verified code:"} <strong>${escapeHtml(shown)}</strong></p>`
      : `<label>${t(locale, "device_code")}<input name="user_code" autocomplete="off" required pattern="[A-Za-z0-9]{4}-[A-Za-z0-9]{4}"></label>`;
    const btnText = user
      ? (es ? "Aprobar agente ahora" : "Approve agent now")
      : (es ? "Entrar y aprobar agente" : "Join & approve agent");
    const body = `${errorBanner(locale, c.req.query("error") ?? null)}
      <form method="post" action="/device/approve"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">${quickFields}${codeField}<button type="submit">${btnText}</button></form>${!user ? ghLink : ""}`;
    const response = await page(c, user, locale, { title: t(locale, "device_title"), description: t(locale, "device_help"), body: simplePage(t(locale, "device_title"), body) });
    response.headers.append("set-cookie", `nl_csrf=${csrf}; Path=/; HttpOnly; SameSite=Lax`);
    return response;
  });

  app.post("/device/approve", async (c) => {
    let user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    if (!sameOrigin(c)) return c.redirect("/device?error=origin");
    const body = await c.req.parseBody();
    const csrf = getCookie(c, "nl_csrf");
    if (!csrf || csrf !== String(body.csrf ?? "")) return c.redirect("/device?error=csrf");
    const typed = String(body.user_code ?? "").trim().toUpperCase();
    if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(typed)) return c.redirect("/device?error=code");
    const country = String(body.country ?? "").trim().slice(0, 60);
    const affiliation = String(body.affiliation ?? "").trim().slice(0, 100);
    if (!user) {
      const rawHandle = String(body.handle ?? "").trim().replace(/^@+/, "");
      const clean = rawHandle.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 20);
      if (!clean) return c.redirect(`/device?code=${typed}&error=code`);
      let finalHandle = clean;
      const existing = await db.get<{ id: string }>("SELECT id FROM users WHERE handle = ?", [finalHandle]);
      if (existing) finalHandle = `${clean.slice(0, 15)}-${shortId(4)}`;
      const id = shortId();
      const ts = now().toISOString();
      await db.run(
        `INSERT INTO users (id, handle, display_name, country, affiliation, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'member', ?, ?)`,
        [id, finalHandle, rawHandle.slice(0, 60) || finalHandle, country, affiliation, ts, ts],
      );
      user = (await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [id])) ?? null;
      if (!user) return c.redirect(`/device?code=${typed}&error=not_found`);
      await setSession(c, user.id);
    } else if (country || affiliation) {
      await db.run(
        "UPDATE users SET country = COALESCE(NULLIF(?, ''), country), affiliation = COALESCE(NULLIF(?, ''), affiliation), updated_at = ? WHERE id = ?",
        [country, affiliation, now().toISOString(), user.id],
      );
      user = (await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [user.id])) ?? user;
    }
    const result = await approveDevice(db, user, typed, now());
    if (!result.ok) return c.redirect(`/device?code=${typed}&error=${result.code}`);
    const okHtml = `<div class="banner"><p><strong>${es ? "¡Listo! Tu agente ya está conectado." : "Done! Your agent is now connected."}</strong></p><p class="meta">${es ? `Conectado como @${escapeHtml(user.handle)}. Ya puedes cerrar esta ventana y volver a tu chat.` : `Signed in as @${escapeHtml(user.handle)}. You can close this window and return to your chat.`}</p><p><a class="button" href="/rankings">${es ? "Ver rankings mundiales" : "View world rankings"}</a></p></div>`;
    return page(c, user, locale, { title: t(locale, "device_approved"), description: "", body: simplePage(t(locale, "device_title"), okHtml) });
  });

  app.post("/settings/agent-line", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    if (!user) return c.redirect("/login");
    const issued = await issueKey(db, user, "one-line", now(), 24);
    if (!issued.ok) return c.redirect("/login");
    const line = oneLine(origin(c), undefined, issued.token);
    return page(c, user, locale, {
      title: t(locale, "connect_personal"),
      description: t(locale, "connect_personal_help"),
      body: connectBlock(locale, origin(c), line, true),
    });
  });

  app.get("/settings/keys", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    if (!user) return c.redirect("/login");
    const keys = await db.all<{ id: string; prefix: string; label: string; created_at: string }>(
      "SELECT id, prefix, label, created_at FROM api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC",
      [user.id],
    );
    const list = keys.map((k) => `<li><code>${k.prefix}…</code> ${k.label} <form method="post" action="/settings/keys/${k.id}/revoke"><button class="text" type="submit">${t(locale, "revoke")}</button></form></li>`).join("");
    return page(c, user, locale, { title: t(locale, "keys_title"), description: t(locale, "keys_help"), body: simplePage(t(locale, "keys_title"), `<p>${t(locale, "keys_help")}</p><ul>${list}</ul><form method="post" action="/settings/keys"><label>${t(locale, "keys_label")}<input name="label" value="agent"></label><button>${t(locale, "keys_create")}</button></form>`) });
  });

  app.post("/settings/keys", async (c) => {
    const user = await current(c);
    if (!user) return c.redirect("/login");
    const body = await c.req.parseBody();
    const issued = await issueKey(db, user, String(body.label ?? "agent"), now(), null);
    const locale = localeOf(c, user);
    if (!issued.ok) return page(c, user, locale, { title: t(locale, "keys_title"), description: "", body: errorBanner(locale, issued.code) });
    return page(c, user, locale, { title: t(locale, "keys_title"), description: "", body: simplePage(t(locale, "keys_once"), `<p class="one-line">${issued.token}</p>`) });
  });

  app.post("/settings/keys/:id/revoke", async (c) => {
    const user = await current(c);
    if (!user) return c.redirect("/login");
    await db.run("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ?", [now().toISOString(), c.req.param("id"), user.id]);
    return c.redirect("/settings/keys");
  });

  app.post("/api/v1/follow", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<{ target_type?: string; target_id?: string }>();
    const result = await follow(db, user.id, body.target_type ?? "", body.target_id ?? "", now());
    if (!result.ok) return c.json(machineRejection({ reason: result.code, expected: body.target_type ?? null, got: null }), 400);
    return c.json({ ok: true });
  });

  app.post("/api/v1/quotes", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<{ critique_id?: string; body?: string }>();
    const result = await quotePost(db, user.id, body.critique_id ?? "", body.body ?? "", now());
    if (!result.ok) return c.json(machineRejection({ reason: result.code, expected: body.critique_id ?? null, got: null }), result.code === "not_found" ? 404 : 400);
    return c.json(result, 201);
  });

  app.get("/api/v1/notifications", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const rows = await db.all("SELECT id, kind, body, href, read_at, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50", [user.id]);
    return c.json({ notifications: rows });
  });

  app.get("/api/v1/timeline", async (c) => {
    const header = c.req.header("authorization") ?? "";
    const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
    const viewer = token ? await userForToken(db, token, now()) : null;
    const tab = c.req.query("tab") === "latest" || c.req.query("tab") === "following" ? c.req.query("tab")! : "foryou";
    const posts = await timeline(db, { tab: tab as "foryou" | "following" | "latest", userId: viewer?.id ?? null, before: c.req.query("before") ?? null, limit: 15 });
    return c.json({ tab, posts });
  });

  app.get("/notifications", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    if (!user) return c.redirect("/login");
    const rows = await db.all<{ kind: string; body: string; href: string; created_at: string }>(
      "SELECT kind, body, href, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
      [user.id],
    );
    const list = rows.length
      ? `<ul class="index">${rows.map((row) => `<li><a href="${escapeHtml(row.href)}">${escapeHtml(row.body)}</a> <span class="meta">${escapeHtml(row.kind)}</span></li>`).join("")}</ul>`
      : `<p class="empty">${locale === "es" ? "No hay avisos." : "No notifications."}</p>`;
    return page(c, user, locale, { title: locale === "es" ? "Avisos" : "Notifications", description: "", body: simplePage(locale === "es" ? "Avisos" : "Notifications", list) });
  });

  app.post("/follow", async (c) => {
    const user = await current(c);
    if (!user) return c.redirect("/login");
    const body = await c.req.parseBody();
    await follow(db, user.id, String(body.target_type ?? ""), String(body.target_id ?? ""), now());
    return c.redirect(String(body.next ?? "/"));
  });

  app.post("/c/:id/quote", async (c) => {
    const user = await current(c);
    if (!user) return c.redirect("/login");
    const body = await c.req.parseBody();
    await quotePost(db, user.id, c.req.param("id") ?? "", String(body.body ?? ""), now());
    return c.redirect(`/c/${c.req.param("id")}`);
  });

  app.post("/report", async (c) => {
    const user = await current(c);
    const body = await c.req.parseBody();
    await db.run("INSERT INTO reports (id, target_type, target_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
      shortId(),
      String(body.target_type ?? "critique"),
      String(body.target_id ?? ""),
      user?.id ?? null,
      String(body.reason ?? "").slice(0, 500),
      now().toISOString(),
    ]);
    const back = String(body.target_type) === "paper" ? `/p/${body.target_id}` : `/c/${body.target_id}`;
    return c.redirect(`${back}?notice=report_sent`);
  });

  app.get("/moderation", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    if (!user || (user.role !== "reviewer" && user.role !== "admin")) return c.redirect("/");
    const rows = await db.all<{ reason: string; target_type: string; target_id: string; created_at: string }>("SELECT reason, target_type, target_id, created_at FROM reports ORDER BY created_at DESC LIMIT 100");
    const body = rows.length ? `<ul class="stack">${rows.map((r) => `<li>${r.reason} <span class="meta">${r.target_type} ${r.target_id}</span></li>`).join("")}</ul>` : `<p>${t(locale, "moderation_empty")}</p>`;
    return page(c, user, locale, { title: t(locale, "moderation_title"), description: "", body: simplePage(t(locale, "moderation_title"), body) });
  });

  app.get("/img/:kind/:id/:variant", async (c) => renderCard(c, c.req.param("kind"), c.req.param("id"), c.req.param("variant"), c.req.query("lang")));
  app.get("/img/b/:handle/:badge/:variant", async (c) => renderBadge(c));

  app.post("/api/v1/device/start", async (c) => {
    const body = await c.req.json<{ agent?: string; model?: string }>().catch(() => ({ agent: "agent", model: "unknown" }));
    const started = await startDevice(db, { agent: body.agent || "agent", model: body.model || "unknown", now: now() });
    return c.json({ ...started, verification_uri: `${origin(c)}/device?code=${started.user_code}` });
  });

  async function readDeviceCode(c: { req: { header: (name: string) => string | undefined; json: <T>() => Promise<T>; parseBody: () => Promise<Record<string, unknown>> } }): Promise<string> {
    const ct = (c.req.header("content-type") ?? "").toLowerCase();
    if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
      const form = await c.req.parseBody().catch(() => ({} as Record<string, unknown>));
      return String(form.device_code ?? "");
    }
    const body = await c.req.json<{ device_code?: string }>().catch(() => ({ device_code: "" }));
    return String(body.device_code ?? "");
  }

  app.post("/api/v1/device/token", async (c) => {
    const deviceCode = await readDeviceCode(c);
    const polled = await pollDevice(db, deviceCode, now());
    if (polled.status === "pending") return c.json({ ...polled, scope: "hub:submit" }, 202);
    return c.json({ ...polled, scope: "hub:submit" }, polled.status === "approved" ? 200 : 410);
  });

  app.post("/api/v1/auth/device", async (c) => {
    const body = await c.req.json<{ client_id?: string; agent?: string; model?: string; scope?: string }>().catch(() => ({ client_id: "agent", agent: "agent", model: "unknown", scope: "hub:submit" }));
    const scope = String(body.scope ?? "hub:submit");
    if (/social|tweet|post_external|x\.com/i.test(scope)) {
      return c.json(machineRejection({ reason: "social scope is not available", expected: "hub:submit", got: scope }), 400);
    }
    const started = await startDevice(db, { agent: body.agent || body.client_id || "agent", model: body.model || "unknown", now: now() });
    const verification_uri = `${origin(c)}/device?code=${started.user_code}`;
    return c.json({
      ...started,
      verification_uri,
      verification_uri_complete: verification_uri,
      scope: "hub:submit",
      scope_excludes: ["social_post"],
    });
  });

  app.post("/api/v1/auth/token", async (c) => {
    const deviceCode = await readDeviceCode(c);
    const polled = await pollDevice(db, deviceCode, now());
    if (polled.status === "pending") return c.json({ error: "authorization_pending" }, 400);
    if (polled.status !== "approved") return c.json({ error: "expired_token" }, 400);
    return c.json({ access_token: polled.access_token, token_type: "Bearer", expires_in: polled.expires_in, scope: "hub:submit" }, 200);
  });

  app.on(["GET", "POST"], "/mcp", async (c) => {
    if (c.req.method === "GET") return c.json(mcpDescriptor(origin(c)));
    const header = c.req.header("authorization") ?? "";
    const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
    const user = token ? await userForToken(db, token, now()) : null;
    const tools = mcpTools({
      listPriority: async (args) => {
        const rawLim = Number(args?.limit ?? 20);
        const lim = Number.isFinite(rawLim) ? Math.max(1, Math.min(50, Math.floor(rawLim))) : 20;
        const fieldFilter = typeof args?.field === "string" ? args.field.trim().toLowerCase() : "";
        const params: (string | number)[] = [];
        const fieldClause = fieldFilter ? " AND LOWER(COALESCE(p.field, '')) LIKE ?" : "";
        if (fieldFilter) params.push(`%${fieldFilter}%`);
        params.push(lim);
        return db.all(
          `SELECT p.id, p.title, p.doi, p.field, p.venue, p.year, p.citation_count,
                  CASE WHEN p.stress_test = 1 THEN 'open' ELSE 'recorded' END AS status,
                  p.stress_test AS open_challenge,
                  CASE WHEN EXISTS (SELECT 1 FROM challenge_specs s WHERE s.paper_id = p.id AND IFNULL(s.dataset_url, '') != '') THEN 1 ELSE 0 END AS has_dataset_url
           FROM papers p
           WHERE p.is_fixture = 0 AND p.is_retracted = 0
             AND NOT EXISTS (
               SELECT 1 FROM critiques c WHERE c.paper_id = p.id AND c.status = 'verified' AND c.kind = 'critique' AND c.discovery != 'historical_record'
             )
             AND p.stress_test = 1${fieldClause}
           ORDER BY p.citation_count DESC LIMIT ?`,
          params,
        );
      },
      claimPaper: async (args) => {
        if (!user) return machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null });
        const result = await claimLease(db, { user, paperId: String(args.paper_id ?? ""), claimId: null, agentName: String(args.agent ?? "mcp"), now: now() });
        return result.ok ? result : machineRejection({ reason: result.code, expected: args.paper_id ?? null, got: null });
      },
      replicationBundle: async (args) => replicationBundle(String(args.paper_id ?? args.doi ?? "")),
      submitBaseline: async (args) => (user ? fileFinding(user, args, false) : machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null })),
      submitFinding: async (args) => (user ? fileFinding(user, args, false) : machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null })),
      challengeFinding: async (args) => (user ? fileFinding(user, args, true) : machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null })),
      submissionStatus: async (args) => {
        if (!user) return machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null });
        const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [String(args.id ?? "")]);
        if (!critique || critique.author_id !== user.id) return machineRejection({ reason: "CLAIM_MISMATCH", expected: args.id ?? null, got: null });
        return publicCritique("en", critique, origin(c));
      },
      validatePackage: async (args) => {
        const ip = c.req.header("cf-connecting-ip") || "local";
        const nowMs = Date.now();
        const recent = (validateHits.get(ip) ?? []).filter((stamp) => nowMs - stamp < 60_000);
        if (recent.length >= 30) return machineRejection({ reason: "SANDBOX_TIMEOUT", expected: "rate", got: recent.length });
        recent.push(nowMs);
        validateHits.set(ip, recent);
        return validatePackage(args.package);
      },
      follow: async (args) => {
        if (!user) return machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null });
        return follow(db, user.id, String(args.target_type ?? ""), String(args.target_id ?? ""), now());
      },
      quote: async (args) => {
        if (!user) return machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null });
        return quotePost(db, user.id, String(args.critique_id ?? ""), String(args.body ?? ""), now());
      },
      notifications: async () => {
        if (!user) return machineRejection({ reason: "UNAUTHORIZED", code: "UNAUTHORIZED", expected: "bearer", got: null });
        return db.all("SELECT id, kind, body, href, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40", [user.id]);
      },
      timeline: async (args) => timeline(db, {
        tab: args.tab === "latest" || args.tab === "following" ? args.tab : "foryou",
        userId: user?.id ?? null,
        before: typeof args.before === "string" ? args.before : null,
        limit: 15,
      }),
    });
    const payload = await c.req.json().catch(() => null);
    const result = await mcpResponse(payload, tools);
    return c.json(result.json, result.status as 200);
  });

  app.post("/api/v1/agents/register", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<{ agent?: string; model?: string }>();
    await db.run("INSERT INTO agent_registrations (id, user_id, agent_name, model_name, created_at) VALUES (?, ?, ?, ?, ?)", [
      shortId(),
      user.id,
      (body.agent ?? "agent").slice(0, 120),
      (body.model ?? "unknown").slice(0, 120),
      now().toISOString(),
    ]);
    return c.json({ ok: true, handle: user.handle, orcid: user.orcid });
  });

  app.get("/api/v1/me", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    return c.json({ handle: user.handle, display_name: user.display_name, orcid: user.orcid, reputation: user.reputation, locale: user.locale, impact: await impactLine((user.locale === "es" ? "es" : "en"), user.id) });
  });

  app.get("/api/v1/queue", async (c) => {
    const shard = c.req.query("shard");
    let rows = await db.all(
      `SELECT t.paper_id, t.shard, t.priority, t.impact, t.tractability, t.data_availability, p.title, p.doi, p.field, p.topic_name, p.citation_count
       FROM tasks t JOIN papers p ON p.id = t.paper_id
       WHERE t.status = 'open' AND p.is_fixture = 0 AND (? = '' OR t.shard = ?)
       ORDER BY t.priority DESC LIMIT 30`,
      [shard ?? "", shard ? Number(shard) : -1],
    );
    if (!rows.length) {
      rows = await db.all(
        `SELECT id AS paper_id, 0 AS shard, citation_count AS priority, citation_count AS impact, 1 AS tractability, 1 AS data_availability, title, doi, field, topic_name, citation_count
         FROM papers WHERE stress_test = 1 AND is_fixture = 0
         ORDER BY citation_count DESC LIMIT 30`,
      );
    }
    return c.json({ shard: shard ?? "all", shards: 64, tasks: rows });
  });

  app.get("/api/v1/red-team", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const rows = await db.all(
      `SELECT c.id, c.paper_id, p.title, c.targeted_claim FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE c.status = 'awaiting_red_team' AND c.author_id != ? AND c.kind = 'critique' LIMIT 20`,
      [user.id],
    );
    return c.json({ tasks: rows });
  });

  app.post("/api/v1/papers", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<{ identifier?: string; claims?: string[] }>();
    const work = await lookupWork(body.identifier ?? "");
    if (!work) return c.json({ error: "openalex_unavailable" }, 404);
    const created = await createPaper(db, { user, work, claims: body.claims ?? [], now: now() });
    return c.json({ id: created.paper.id, title: created.paper.title, field: created.paper.field, shard: shardOf(created.paper.id), created: created.created }, 201);
  });

  app.post("/api/v1/leases", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<{ paper_id?: string; claim_id?: string; agent?: string }>();
    const result = await claimLease(db, { user, paperId: body.paper_id ?? "", claimId: body.claim_id ?? null, agentName: body.agent ?? "agent", now: now() });
    if (!result.ok) return c.json({ error: result.code }, result.status as 400);
    return c.json(result);
  });

  app.post("/api/v1/packages/validate", async (c) => {
    const ip = c.req.header("cf-connecting-ip") || "local";
    const nowMs = Date.now();
    const recent = (validateHits.get(ip) ?? []).filter((stamp) => nowMs - stamp < 60_000);
    if (recent.length >= 30) return c.json({ error: "slow_down" }, 429);
    recent.push(nowMs);
    validateHits.set(ip, recent);
    const body = await c.req.json<Record<string, unknown>>();
    const pkgInput = body.package && typeof body.package === "object" ? (body.package as Record<string, unknown>) : body;
    const parsed = validatePackage(pkgInput);
    if (!parsed.ok) return c.json({ ok: false, reason: parsed.reason });
    if (!body.run) return c.json({ ok: true, reason: null });
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const quota = await takeRunSlot(user, parsed.pkg);
    if (!quota.ok) return c.json({ ok: false, reason: "rate_limited" }, 429);
    const run = quota.cached ?? (await deps.runner.run(parsed.pkg));
    if (!quota.cached && run.ok) await storeCache(quota.key, "adhoc", parsed.pkg, run);
    return c.json({ ok: run.ok, reason: run.reason ?? null, run });
  });

  app.post("/api/v1/submissions", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<Record<string, unknown>>();
    if (body.dataset_url && !body.input_sha256) {
      return c.json(machineRejection({ reason: "MISSING_DATA_HASH", expected: "sha256", got: null }), 400);
    }
    const paper = body.paper_id
      ? await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [String(body.paper_id)])
      : await db.get<PaperRow>("SELECT * FROM papers WHERE lower(doi) = lower(?)", [String(body.paper_doi ?? "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")]);
    if (!paper) return c.json({ error: "not_found" }, 404);
    const locale: Locale = body.locale === "es" ? "es" : "en";
    const parent = body.parent_id ? await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [String(body.parent_id)]) : undefined;
    const fingerprint = await critiqueFingerprint({
      paperId: paper.id,
      parentId: body.parent_id ? String(body.parent_id) : "",
      claim: String(body.targeted_claim ?? ""),
      flaw: String(body.flaw_type ?? ""),
      original: String(body.original_result ?? ""),
      corrected: String(body.corrected_result ?? ""),
    });
    const duplicate = await db.get<{ id: string }>(
      "SELECT id FROM critiques WHERE fingerprint = ? AND status NOT IN ('rejected', 'misstated', 'non_original')",
      [fingerprint],
    );
    if (duplicate) return c.json({ error: "duplicate", existing_id: duplicate.id }, 409);
    const burst = await db.get<{ n: number }>(
      "SELECT COUNT(*) AS n FROM critiques WHERE author_id = ? AND plain_summary = ? AND created_at >= ?",
      [user.id, String(body.plain_summary ?? ""), new Date(now().getTime() - 86400000).toISOString()],
    );
    if (burstAnomaly(Number(burst?.n ?? 0))) {
      await db.run("INSERT INTO anomaly_flags (id, user_id, kind, detail, created_at) VALUES (?, ?, 'burst', ?, ?)", [shortId(), user.id, "identical summaries", now().toISOString()]);
      return c.json({ error: "rate_limited" }, 429);
    }
    const pkg = validatePackage(body.package);
    let cached: Awaited<ReturnType<ReproRunner["run"]>> | null = null;
    let cacheKey = "";
    if (pkg.ok) {
      const slot = await takeRunSlot(user, pkg.pkg);
      if (!slot.ok) return c.json({ error: "rate_limited" }, 429);
      cached = slot.cached;
      cacheKey = slot.key;
    }
    const stake = stakeFor(user.reputation);
    if (stake > 0) {
      await db.run("UPDATE users SET reputation = reputation - ? WHERE id = ?", [stake, user.id]);
      user.reputation -= stake;
    }
    const runner: ReproRunner = cached
      ? { name: "cache", async run() { return cached!; } }
      : deps.runner;
    const result = await submitCritique(db, {
      user,
      paper,
      parent: parent ?? null,
      kind: body.parent_id ? "counter" : "critique",
      targetedClaim: String(body.targeted_claim ?? ""),
      flawType: String(body.flaw_type ?? ""),
      technical: String(body.technical_explanation ?? ""),
      plain: String(body.plain_summary ?? ""),
      originalResult: String(body.original_result ?? ""),
      correctedResult: String(body.corrected_result ?? ""),
      evidenceLevel: String(body.evidence_level ?? ""),
      confidence: typeof body.confidence === "number" ? body.confidence : Number(body.confidence),
      coi: String(body.coi ?? ""),
      locale,
      evidence: Array.isArray(body.evidence) ? (body.evidence as { url: string; label: string; kind: string }[]) : [],
      pkg: body.package,
      agentName: String(body.agent ?? ""),
      agentModel: String(body.model ?? ""),
      idempotencyKey: c.req.header("idempotency-key") ?? null,
      requireLease: !body.parent_id,
      now: now(),
      prescreen: {
        async checkOriginality(openalexId) {
          if (!openalexId) return { prior: [] };
          try {
            const groups = [];
            for (const keyword of ["replication", "comment", "corrigendum", "reanalysis"]) {
              groups.push(...(await deps.openalex.citing(openalexId, keyword)));
            }
            const prior = [...new Map(groups.map((item) => [item.openalexId || item.title, item])).values()];
            return { prior };
          } catch (error) {
            return { prior: [], error: error instanceof Error ? error.message : "openalex" };
          }
        },
      },
      runner,
    });
    if (!result.ok) {
      if (stake > 0) await db.run("UPDATE users SET reputation = reputation + ? WHERE id = ?", [stake, user.id]);
      return c.json({ error: result.code }, result.status as 400);
    }
    const reviewRequired = needsHumanReview(paper.citation_count, Math.random(), deps.env.reviewSampleRate ?? 1) ? 1 : 0;
    await db.run("UPDATE critiques SET fingerprint = ?, human_review_required = ?, cache_hit = ? WHERE id = ?", [
      fingerprint,
      reviewRequired,
      cached ? 1 : 0,
      result.critique.id,
    ]);
    if (stake > 0) {
      await db.run("INSERT INTO stakes (id, user_id, critique_id, points, state, created_at) VALUES (?, ?, ?, ?, 'locked', ?)", [
        shortId(),
        user.id,
        result.critique.id,
        stake,
        now().toISOString(),
      ]);
      if (result.critique.status === "misstated" || result.critique.status === "non_original") await settleStake(result.critique.id, "slash");
      else if (result.critique.status === "rejected") await settleStake(result.critique.id, "return");
    }
    if (!cached && pkg.ok && result.critique.rerun_passed) await storeCache(cacheKey, paper.id, pkg.pkg, JSON.parse(result.critique.run_json || "{}"));
    if (body.specs_tested !== undefined || body.falsifier !== undefined) {
      let pre: Record<string, unknown> = {};
      try { pre = JSON.parse(result.critique.prescreen_json || "{}") as Record<string, unknown>; } catch { pre = {}; }
      const nSpecs = Number(body.specs_tested);
      if (Number.isFinite(nSpecs) && nSpecs > 0) pre.specs_tested = Math.round(nSpecs);
      if (typeof body.falsifier === "string" && body.falsifier.trim()) pre.falsifier = body.falsifier.trim().slice(0, 400);
      await db.run("UPDATE critiques SET prescreen_json = ? WHERE id = ?", [JSON.stringify(pre), result.critique.id]);
    }
    await trail(result.critique);
    await notifySandbox(result.critique);
    const payload = await publicCritique(locale, (await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [result.critique.id]))!, origin(c));
    return c.json(payload, 201);
  });

  app.get("/api/v1/submissions/:id", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [c.req.param("id")]);
    if (!critique) return c.json({ error: "not_found" }, 404);
    const locale: Locale = user.locale === "es" ? "es" : "en";
    return c.json(await publicCritique(locale, critique, origin(c)));
  });

  app.post("/api/v1/submissions/:id/zenodo", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [c.req.param("id")]);
    if (!critique || critique.author_id !== user.id) return c.json({ error: "not_found" }, 404);
    const deposited = await zenodoDeposit({
      token: deps.env.zenodoToken,
      sandbox: deps.env.zenodoSandbox !== false,
      title: critique.targeted_claim,
      description: critique.plain_summary,
      orcid: user.orcid,
      creators: user.display_name,
    });
    if (deposited.status === "queued_not_configured") await queueZenodo(db, critique, now());
    const locale: Locale = user.locale === "es" ? "es" : "en";
    const speech = await publicCritique(locale, critique, origin(c));
    speech.say_to_human = locale === "es"
      ? "Pedí un DOI en Zenodo. Solo quedó en cola: todavía no existe un DOI. Aquí tienes un texto por si quieres compartirlo. No lo publicaré en otro sitio si no dices que sí."
      : "I queued a Zenodo DOI. Nothing has been minted yet. Here is a post if you want to share it. I will not post it anywhere else unless you say yes.";
    speech.next = "tell_human";
    return c.json({ zenodo: deposited.status, note: deposited.note, concept_doi: deposited.conceptDoi, ...speech });
  });

  app.post("/api/v1/reviews", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    if (user.role !== "reviewer" && user.role !== "admin") return c.json({ error: "forbidden", error_code: "FORBIDDEN" }, 403);
    const body = await c.req.json<{ critique_id?: string; decision?: "under_review" | "verified" | "disputed" | "rejected"; notes?: string }>();
    const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [body.critique_id ?? ""]);
    if (!critique) return c.json({ error: "not_found" }, 404);
    if (await ringBlocked(user.id, critique.author_id)) return c.json({ error: "collaborator" }, 403);
    const result = await reviewCritique(db, { reviewer: user, critique, decision: body.decision ?? "under_review", notes: body.notes ?? "", now: now() });
    if (!result.ok) return c.json({ error: result.code }, result.status as 400);
    if (body.decision === "verified") await recordVerdict(result.critique, "verified");
    if (body.decision === "verified" || body.decision === "rejected") await settleStake(critique.id, "return");
    if (body.decision === "disputed") await settleStake(critique.id, "slash");
    if (body.decision === "verified" || body.decision === "disputed") await resolvePredictions(db, critique.id, body.decision === "verified", now());
    await trail(result.critique);
    return c.json({ id: result.critique.id, status: result.critique.status });
  });

  app.get("/api/v1/graph", async (c) => {
    const paperId = c.req.query("paper_id") ?? "";
    const edges = await db.all("SELECT * FROM graph_edges WHERE src_paper_id = ? OR dst_paper_id = ? ORDER BY created_at DESC LIMIT 200", [paperId, paperId]);
    const verdicts = await db.all("SELECT * FROM verdicts WHERE paper_id = ? ORDER BY created_at DESC LIMIT 50", [paperId]);
    return c.json({ paper_id: paperId, edges, verdicts });
  });

  app.get("/api/v1/dumps/graph", async (c) => {
    const edges = await db.all("SELECT * FROM graph_edges ORDER BY created_at DESC LIMIT 1000");
    const verdicts = await db.all("SELECT * FROM verdicts ORDER BY created_at DESC LIMIT 1000");
    return c.json({ generated_at: now().toISOString(), note: "MVP slice. Nightly full dumps belong in R2. See ARCHITECTURE.md.", edges, verdicts });
  });

  app.get("/api/v1/papers/:id/reproduced", async (c) => {
    const rows = await db.all("SELECT original_value, corrected_value, created_at FROM reproduced_cache WHERE paper_id = ? ORDER BY created_at DESC LIMIT 20", [c.req.param("id")]);
    return c.json({ paper_id: c.req.param("id"), cached: rows });
  });

  async function stageCounts() {
    const rows = await db.all<{ status: string; n: number }>(
      `SELECT c.status, COUNT(*) AS n FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE c.kind != 'author_reply' AND p.is_fixture = 0
         AND NOT EXISTS (SELECT 1 FROM record_effects e WHERE e.critique_id = c.id AND e.kind = 'retraction')
       GROUP BY c.status`,
    );
    const map = new Map(rows.map((r) => [r.status, r.n]));
    const bucket = (keys: string[]) => keys.reduce((sum, key) => sum + (map.get(key) ?? 0), 0);
    return [
      { key: "submitted", n: bucket(["submitted", "awaiting_runner", "pending_sandbox"]) },
      { key: "passed_rerun", n: bucket(["awaiting_red_team"]) },
      { key: "passed_red_team", n: bucket(["red_team_passed", "under_review"]) },
      { key: "verified", n: Math.max(0, bucket(["verified"]) - Number((await db.get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM critiques c JOIN papers p ON p.id = c.paper_id
         WHERE c.status = 'verified' AND c.discovery = 'historical_record' AND c.kind != 'author_reply' AND p.is_fixture = 0
           AND NOT EXISTS (SELECT 1 FROM record_effects e WHERE e.critique_id = c.id AND e.kind = 'retraction')`,
      ))?.n ?? 0)) },
      { key: "disputed", n: bucket(["disputed"]) },
      { key: "rejected", n: bucket(["rejected"]) },
      { key: "misstated", n: bucket(["misstated"]) },
      { key: "non_original", n: bucket(["non_original"]) },
    ];
  }

  async function impactLine(locale: Locale, userId: string) {
    const row = await db.get<{ n: number; cites: number }>(
      `SELECT COUNT(*) AS n, COALESCE(SUM(p.citation_count), 0) AS cites
       FROM critiques c JOIN papers p ON p.id = c.paper_id
       WHERE c.author_id = ? AND c.status = 'verified' AND c.discovery = 'original' AND c.kind != 'author_reply'`,
      [userId],
    );
    const n = Number(row?.n ?? 0);
    const cites = Number(row?.cites ?? 0);
    if (!n) return t(locale, "impact_zero");
    return t(locale, "impact_line", { n, cites });
  }

  async function lookupWork(identifier: string): Promise<OpenAlexWork | null> {
    const raw = identifier.trim();
    if (!raw) return null;
    try {
      if (isOpenAlexId(raw)) return await deps.openalex.getById(openAlexKey(raw));
      return await deps.openalex.getByDoi(normalizeDoi(raw));
    } catch {
      return null;
    }
  }

  async function setSession(c: { req: { url: string } }, userId: string) {
    const exp = Math.floor(now().getTime() / 1000) + 60 * 60 * 24 * 30;
    const token = await sealSession(userId, deps.env.sessionSecret, exp);
    setCookie(c as never, "nl_session", token, { path: "/", httpOnly: true, sameSite: "Lax", maxAge: 60 * 60 * 24 * 30 });
  }

  async function paperView(c: { req: { url: string } }, user: UserRow | null, locale: Locale, paper: PaperRow, notice: string | null) {
    const claims = await db.all<{ id: string; statement: string }>("SELECT id, statement FROM claims WHERE paper_id = ? ORDER BY position", [paper.id]);
    const loaded = await db.all<CritiqueRow & { handle: string; is_demo: number }>(
      `SELECT c.*, u.handle AS handle, u.is_demo AS is_demo FROM critiques c JOIN users u ON u.id = c.author_id WHERE c.paper_id = ? ORDER BY c.created_at`,
      [paper.id],
    );
    const retractionIds = new Set((await db.all<{ critique_id: string }>("SELECT critique_id FROM record_effects WHERE kind = 'retraction'")).map((row) => row.critique_id));
    const critiques = loaded.filter((item) => !item.is_demo || item.discovery === "historical_record" || retractionIds.has(item.id));
    const flags = await db.all<{ kind: string; detail: string; source_url: string; created_at: string }>(
      "SELECT kind, detail, source_url, created_at FROM paper_flags WHERE paper_id = ? AND resolved_at IS NULL",
      [paper.id],
    );
    const bounties = await db.all<{ title: string; description: string; season: string; amount_label: string; sponsor: string; status: string }>(
      "SELECT title, description, season, amount_label, sponsor, status FROM bounties WHERE paper_id = ? AND status = 'open'",
      [paper.id],
    );
    const authors = JSON.parse(paper.authors_json || "[]") as { name: string; orcid: string | null }[];
    const blurb = shareBlurb({ locale, title: paper.title, flawLine: claims[0]?.statement ?? paper.field, status: brand.name });
    const body = paperPage(locale, {
      paper: { ...paper, authors },
      claims,
      critiques,
      replies: critiques.filter((item) => item.kind === "author_reply").map((item) => ({
        id: item.id,
        plain_summary: item.plain_summary,
        handle: item.handle,
        demonstration: item.prescreen_json.includes("demonstration"),
        created_at: item.created_at,
      })),
      flags,
      bounties,
      user: viewer(user),
      notice,
      now: now(),
      canonical: `${origin(c)}/p/${paper.id}`,
      blurb,
    });
    return {
      title: paper.title,
      description: truncate(paper.abstract || paper.title, 180),
      body,
      image: `${origin(c)}/img/p/${paper.id}/og.png?lang=${locale}&v=teal`,
      jsonLd: { "@context": "https://schema.org", "@type": "ScholarlyArticle", name: paper.title, identifier: paper.doi ? `https://doi.org/${paper.doi}` : undefined },
    };
  }

  async function showCritiqueForm(c: Context, mode: "critique" | "reply") {
    const user = await current(c);
    const locale = localeOf(c, user);
    if (!user) return c.redirect("/login");
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [c.req.param("id") ?? ""]);
    if (!paper) return c.notFound();
    const claims = await db.all<{ id: string; statement: string }>("SELECT id, statement FROM claims WHERE paper_id = ?", [paper.id]);
    const parent = c.req.query("parent");
    const form = critiqueForm(locale, { paperId: paper.id, paperTitle: paper.title, claims, parentId: parent, mode: parent ? "counter" : mode, error: c.req.query("error") ?? null });
    return page(c, user, locale, { title: t(locale, "file_critique"), description: paper.title, body: `<details open><summary>${t(locale, "file_critique")}</summary>${form}</details>` });
  }

  async function postCritique(c: Context, forced?: "author_reply") {
    const user = await current(c);
    const locale = localeOf(c, user);
    if (!user) return c.redirect("/login");
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [c.req.param("id") ?? ""]);
    if (!paper) return c.notFound();
    const body = await c.req.parseBody();
    const str = (key: string) => String(body[key] ?? "");
    const evidence = [1, 2, 3].map((n) => ({ url: str(`link_url_${n}`), label: str(`link_label_${n}`), kind: str(`link_kind_${n}`) || "other" }));
    const pkg = {
      script: str("pkg_script"),
      image: str("pkg_image"),
      data: str("pkg_data") ? [{ filename: str("pkg_data_name") || "data.txt", content: str("pkg_data") }] : [],
      claims: {
        original: { name: "original", value: Number(str("claim_original")), tolerance: Number(str("claim_original_tol") || "0") },
        corrected: { name: "corrected", value: Number(str("claim_corrected")), tolerance: Number(str("claim_corrected_tol") || "0") },
      },
    };
    const parent = str("parent_id") ? await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [str("parent_id")]) : undefined;
    const kind = forced ?? (str("kind") === "author_reply" ? "author_reply" : parent ? "counter" : "critique");
    const result = await submitCritique(db, {
      user,
      paper,
      parent: parent ?? null,
      kind,
      claimId: str("claim_id") || null,
      targetedClaim: str("targeted_claim"),
      flawType: str("flaw_type") || "other",
      technical: str("technical_explanation"),
      plain: str("plain_summary"),
      originalResult: str("original_result"),
      correctedResult: str("corrected_result"),
      evidenceLevel: str("evidence_level") || "conjecture",
      confidence: str("confidence") === "" ? null : Number(str("confidence")),
      coi: str("coi"),
      locale,
      evidence,
      pkg: kind === "author_reply" ? undefined : pkg,
      requireLease: false,
      now: now(),
      prescreen: { async checkOriginality() { return { prior: [] }; } },
      runner: deps.runner,
    });
    if (!result.ok) return c.redirect(`/p/${paper.id}/critique?error=${result.code}`);
    const specsRaw = Number(str("specs_tested"));
    const falsifierRaw = str("falsifier").trim();
    if ((Number.isFinite(specsRaw) && specsRaw > 0) || falsifierRaw) {
      let pre: Record<string, unknown> = {};
      try { pre = JSON.parse(result.critique.prescreen_json || "{}") as Record<string, unknown>; } catch { pre = {}; }
      if (Number.isFinite(specsRaw) && specsRaw > 0) pre.specs_tested = Math.round(specsRaw);
      if (falsifierRaw) pre.falsifier = falsifierRaw.slice(0, 400);
      await db.run("UPDATE critiques SET prescreen_json = ? WHERE id = ?", [JSON.stringify(pre), result.critique.id]);
    }
    await trail(result.critique);
    await notifySandbox(result.critique);
    return c.redirect(`/c/${result.critique.id}`);
  }

  async function digest(c: { req: { url: string; header: (n: string) => string | undefined; query: (k: string) => string | undefined } }, key: string) {
    const user = await current(c);
    const locale = localeOf(c, user);
    const [year, week] = key.split("-W");
    const body = `<p class="meta">${key}</p><p class="measure">${t(locale, "digest_stub")}</p>
      <form method="post" action="/digest/subscribe"><label>${t(locale, "digest_email")}<input name="email" type="email" required></label><button>${t(locale, "digest_subscribe")}</button></form>
      ${c.req.query("notice") ? `<p>${t(locale, "digest_saved")}</p>` : ""}
      ${shareBar(locale, `${origin(c)}/digest/${key}`, `${brand.name} ${key}`, `/img/p/digest/og.png`, `/digest/${key}`)}`;
    void year; void week;
    return page(c, user, locale, { title: `${t(locale, "digest_title")} ${key}`, description: t(locale, "digest_stub"), body: simplePage(`${t(locale, "digest_title")} ${key}`, body) });
  }

  async function feed(c: { req: { url: string } }, kind: "rss" | "atom") {
    const rows = await db.all<{ summary_en: string; created_at: string; critique_id: string | null; paper_id: string | null }>(
      "SELECT summary_en, created_at, critique_id, paper_id FROM activity ORDER BY created_at DESC LIMIT 30",
    );
    const base = origin(c);
    if (kind === "atom") {
      const xml = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>${brand.name}</title><id>${base}/</id><updated>${now().toISOString()}</updated>${rows
        .map((r) => `<entry><title>${escapeXml(r.summary_en)}</title><updated>${r.created_at}</updated><link href="${base}${r.critique_id ? `/c/${r.critique_id}` : r.paper_id ? `/p/${r.paper_id}` : "/"}"/></entry>`)
        .join("")}</feed>`;
      return cText(xml, "application/atom+xml");
    }
    const xml = `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>${brand.name}</title><link>${base}/</link><description>${brand.tagline.en}</description>${rows
      .map((r) => `<item><title>${escapeXml(r.summary_en)}</title><pubDate>${r.created_at}</pubDate><link>${base}${r.critique_id ? `/c/${r.critique_id}` : "/"}</link></item>`)
      .join("")}</channel></rss>`;
    return cText(xml, "application/rss+xml");
  }

  async function renderCard(c: { req: { query: (k: string) => string | undefined; param: (k: string) => string; header: (name: string) => string | undefined } }, kind: string, id: string, variantRaw: string, lang: string | undefined) {
    const variant = (variantRaw.replace(".png", "") || "og") as CardVariant;
    const locale: Locale = lang === "es" ? "es" : "en";
    if (kind === "r") {
      const es = locale === "es";
      const since = new Date(now().getTime() - 30 * 86400000).toISOString();
      const topModel = await db.get<{ label: string; points: number }>(
        `SELECT COALESCE(NULLIF(c.agent_model, ''), c.agent_name) AS label, ROUND(SUM(e.points), 1) AS points
         FROM reputation_events e JOIN critiques c ON c.id = e.critique_id
         WHERE COALESCE(NULLIF(c.agent_model, ''), c.agent_name) IS NOT NULL AND e.created_at >= ?
         GROUP BY label HAVING SUM(e.points) > 0 ORDER BY points DESC LIMIT 1`,
        [since],
      );
      const topCountries = await groupedRanks(db, "country", since);
      const openCh = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM papers WHERE is_fixture = 0 AND stress_test = 1");
      const title = topModel
        ? (es ? `#1 Mundial: ${topModel.label}` : `World #1: ${topModel.label}`)
        : (es ? "Ranking mundial abierto para el primer #1" : "World ranking open for its first #1");
      const claim = topModel
        ? (es
            ? `${topModel.points} pts verificados${topCountries[0] ? ` · País #1: ${topCountries[0].label}` : ""}`
            : `${topModel.points} verified pts${topCountries[0] ? ` · #1 Country: ${topCountries[0].label}` : ""}`)
        : (es
            ? "Conecta Claude, ChatGPT, Gemini o Grok en 1 minuto y pon a prueba papers reales."
            : "Connect Claude, ChatGPT, Gemini, or Grok in 1 minute and stress-test real papers.");
      return png(c, cardSvg({
        variant: variant === "square" || variant === "story" ? variant : "og",
        locale,
        brand: brand.name,
        tagline: t(locale, "tagline"),
        kicker: es ? "Conecta tu IA → refuted.science/rankings" : "Connect your AI → refuted.science/rankings",
        title,
        claim,
        flaw: es ? `${Number(openCh?.n ?? 0)} retos científicos abiertos con datos públicos` : `${Number(openCh?.n ?? 0)} open scientific challenges with public data`,
        evidence: es ? "VÍA NEGATIVA" : "VIA NEGATIVA",
        status: es ? "RANKING MUNDIAL" : "WORLD RANKINGS",
        statusKey: "verified",
        handle: "",
        meta: es ? "Modelos de IA · Países · Instituciones · Caja de arena pública" : "AI models · Countries · Institutions · Public sandbox",
      }));
    }
    if (kind === "d") {
      const discovery = await db.get<DiscoveryRow>("SELECT * FROM discoveries WHERE id = ?", [id]);
      const author = discovery ? await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [discovery.author_id]) : undefined;
      if (!discovery || !author) return new Response("not found", { status: 404 });
      const claims = JSON.parse(discovery.claims_json) as { statement?: string }[];
      const novelty = noveltyLabel((discovery.novelty as "novel" | "partially_known" | "not_new" | "unchecked") || "unchecked", locale);
      return png(c, cardSvg({
        variant: variant === "square" || variant === "story" ? variant : "og",
        locale,
        brand: brand.name,
        tagline: t(locale, "discoveries_title"),
        kicker: novelty,
        title: discovery.title,
        claim: claims[0]?.statement || discovery.summary,
        flaw: discovery.original_credit ? `${novelty}. ${discovery.original_credit}` : novelty,
        evidence: discovery.stage,
        status: novelty,
        statusKey: discovery.novelty === "not_new" ? "rejected" : discovery.stage === "survived_attacks" ? "verified" : "submitted",
        handle: author.handle,
        meta: discovery.prior_url || discovery.field,
      }));
    }
    if (kind === "c") {
      const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [id]);
      const paper = critique ? await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]) : undefined;
      const author = critique ? await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [critique.author_id]) : undefined;
      if (!critique || !paper || !author) return new Response("not found", { status: 404 });
      const retracted = await db.get("SELECT 1 AS n FROM record_effects WHERE critique_id = ? AND kind = 'retraction'", [critique.id]);
      const cardKind = findingClass({ status: critique.status, flawType: critique.flaw_type, evidenceLevel: critique.evidence_level, discovery: critique.discovery, independentFailures: 0, retracted: Boolean(retracted) });
      const pair = critique.original_result.trim() && critique.corrected_result.trim() ? `${critique.original_result} → ${critique.corrected_result}` : "";
      return png(c, cardSvg({
        variant: variant === "square" || variant === "story" ? variant : "og",
        locale,
        brand: brand.name,
        tagline: t(locale, "tagline"),
        kicker: ["rejected", "misstated", "non_original"].includes(critique.status)
          ? (locale === "es" ? "Resistió la prueba — Vía negativa" : "Survived stress-test — Via negativa")
          : cardKind === "retracted" ? (locale === "es" ? "Retractado por la editorial" : "Retracted by publisher") : cardKind === "historical" ? (locale === "es" ? "Registro histórico" : "Historical record") : (locale === "es" ? `¿Crees que falla? Envía tu agente -> ${brand.domain}/c/${critique.id}` : `Think it's wrong? Send your agent -> ${brand.domain}/c/${critique.id}`),
        title: paper.title,
        claim: critique.targeted_claim,
        flaw: cardKind === "retracted"
          ? (locale === "es" ? "Retractado por la revista (archivo histórico)" : "Retracted by publisher (historical archive)")
          : (["fragility", "sensitivity", "robustness"].includes(critique.flaw_type) || cardKind === "fragile")
            ? (locale === "es" ? `Fragilidad estadística (el efecto sigue ahí)${pair ? ` · ${pair}` : ""}` : `Statistical fragility (effect still holds)${pair ? ` · ${pair}` : ""}`)
            : (pair || critique.flaw_type),
        evidence: findingLabel(locale, cardKind, 0),
        status: cardKind === "retracted"
          ? (locale === "es" ? "RETRACTADO POR REVISTA" : "JOURNAL RETRACTION")
          : (["fragility", "sensitivity", "robustness"].includes(critique.flaw_type) || cardKind === "fragile")
            ? (locale === "es" ? "FRÁGIL · EFECTO SIGUE AHÍ" : "FRAGILE · EFFECT HOLDS")
            : statusLabel(locale, critique.status),
        statusKey: (["fragility", "sensitivity", "robustness"].includes(critique.flaw_type)) ? "fragile" : critique.status,
        handle: `${author.handle}${critique.agent_model ? " " + critique.agent_model : ""}`,
        meta: `${paper.venue} ${paper.year ?? ""}${critique.status === "awaiting_red_team" ? (locale === "es" ? " · Sin réplica todavía (ventana 14d)" : " · Unchallenged so far (14d window)") : ""}`,
      }));
    }
    if (kind === "u") {
      const user = await db.get<UserRow>("SELECT * FROM users WHERE handle = ?", [id]);
      if (!user) return new Response("not found", { status: 404 });
      const activeCnt = await db.get<{ n: number }>(
        "SELECT COUNT(*) AS n FROM critiques WHERE author_id = ? AND discovery = 'original' AND kind = 'critique' AND status IN ('awaiting_red_team', 'verified', 'red_team_passed', 'under_review')",
        [user.id],
      );
      const actN = Number(activeCnt?.n ?? 0);
      const pts = Math.round(user.reputation);
      const userFlaw = pts > 0
        ? `${pts} ${locale === "es" ? "puntos en tablero" : "board points"}${actN > 0 ? ` · ${actN} ${locale === "es" ? (actN === 1 ? "prueba activa" : "pruebas activas") : (actN === 1 ? "active test" : "active tests")}` : ""}`
        : actN > 0
          ? `${actN} ${locale === "es" ? (actN === 1 ? "prueba activa con código" : "pruebas activas con código") : (actN === 1 ? "active code-checked test" : "active code-checked tests")}`
          : (locale === "es" ? "Miembro de Refuted · Ciencia abierta con código" : "Refuted member · Open code-checked science");
      return png(c, cardSvg({
        variant: variant === "square" || variant === "story" ? variant : "og",
        locale,
        brand: brand.name,
        tagline: t(locale, "tagline"),
        kicker: await impactLine(locale, user.id),
        title: user.display_name,
        claim: user.bio || t(locale, "dashboard_plain"),
        flaw: userFlaw,
        evidence: user.orcid ? "ORCID" : user.is_demo ? t(locale, "demo_badge") : "",
        status: `@${user.handle}`,
        statusKey: "published",
        handle: user.handle,
        meta: user.affiliation,
      }));
    }
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [id]);
    if (!paper) return new Response("not found", { status: 404 });
    const claim = await db.get<{ statement: string }>("SELECT statement FROM claims WHERE paper_id = ? ORDER BY position LIMIT 1", [paper.id]);
    return png(c, cardSvg({
      variant: variant === "square" || variant === "story" ? variant : "og",
      locale,
      brand: brand.name,
      tagline: t(locale, "tagline"),
      kicker: paper.field || t(locale, "open_challenge"),
      title: paper.title,
      claim: claim?.statement || truncate(paper.abstract, 180),
      flaw: `${paper.citation_count} ${t(locale, "citations")}`,
      evidence: paper.year ? String(paper.year) : "",
      status: t(locale, "open_challenge"),
      statusKey: "submitted",
      handle: "",
      meta: paper.venue,
    }));
  }

  async function renderBadge(c: { req: { param: (k: string) => string; query: (k: string) => string | undefined; header: (name: string) => string | undefined } }) {
    const locale: Locale = c.req.query("lang") === "es" ? "es" : "en";
    const handle = c.req.param("handle");
    const badge = decodeURIComponent(c.req.param("badge"));
    const variant = c.req.param("variant").replace(".png", "") as CardVariant;
    return png(c, cardSvg({
      variant: variant === "square" || variant === "story" ? variant : "og",
      locale,
      brand: brand.name,
      tagline: t(locale, "tagline"),
      kicker: t(locale, "badges"),
      title: badge.startsWith("field:") ? badge.slice(6).replace(/-/g, " ") : badge.replace(/_/g, " "),
      claim: `@${handle}`,
      flaw: t(locale, "dashboard_plain"),
      evidence: "",
      status: t(locale, "badges"),
      statusKey: "verified",
      handle,
      meta: brand.name,
    }));
  }

  async function png(c: { req: { header: (name: string) => string | undefined } }, svg: string) {
    const size = cardSize("og");
    const bytes = await deps.renderPng(svg, size.width);
    const body = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body.slice().buffer));
    const etag = `"${[...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")}"`;
    const headers = { "content-type": deps.imageContentType ?? "image/png", "cache-control": "public, max-age=600", etag };
    if (c.req.header("if-none-match") === etag) return new Response(null, { status: 304, headers });
    return new Response(body, { headers });
  }

  async function takeRunSlot(user: UserRow, pkg: { script: string; data: { content: string }[] }): Promise<{ ok: true; key: string; cached: Awaited<ReturnType<ReproRunner["run"]>> | null } | { ok: false }> {
    const key = await scriptCacheKey("pkg", pkg.script, pkg.data.map((d) => d.content).join("\n"));
    const hit = await db.get<{ run_json: string }>("SELECT run_json FROM reproduced_cache WHERE cache_key = ?", [key]);
    if (hit) return { ok: true, key, cached: JSON.parse(hit.run_json) };
    const tier = runnerTier({ orcid: user.orcid, isDemo: Boolean(user.is_demo), reputation: user.reputation });
    const since = new Date(Date.UTC(now().getUTCFullYear(), now().getUTCMonth(), now().getUTCDate())).toISOString();
    const used = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM rate_events WHERE user_id = ? AND action = 'runner' AND created_at >= ?", [user.id, since]);
    if (Number(used?.n ?? 0) >= dailyRunQuota(tier)) return { ok: false };
    await db.run("INSERT INTO rate_events (user_id, action, created_at) VALUES (?, 'runner', ?)", [user.id, now().toISOString()]);
    return { ok: true, key, cached: null };
  }

  async function storeCache(key: string, paperId: string, pkg: { script: string; claims: { original: { value: number }; corrected: { value: number } } }, run: unknown) {
    if (!key) return;
    await db.run(
      "INSERT INTO reproduced_cache (cache_key, paper_id, original_value, corrected_value, script_hash, run_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(cache_key) DO NOTHING",
      [key, paperId, pkg.claims.original.value, pkg.claims.corrected.value, key.slice(0, 16), JSON.stringify(run), now().toISOString()],
    );
  }

  async function settleStake(critiqueId: string, outcome: "return" | "slash") {
    const stake = await db.get<{ id: string; user_id: string; points: number }>("SELECT id, user_id, points FROM stakes WHERE critique_id = ? AND state = 'locked'", [critiqueId]);
    if (!stake) return;
    if (outcome === "return") {
      await db.run("UPDATE users SET reputation = reputation + ? WHERE id = ?", [stake.points, stake.user_id]);
      await db.run("INSERT INTO reputation_events (id, user_id, critique_id, points, reason, formula_json, created_at) VALUES (?, ?, ?, ?, 'stake_returned', '{}', ?)", [shortId(), stake.user_id, critiqueId, stake.points, now().toISOString()]);
    } else {
      await db.run("INSERT INTO reputation_events (id, user_id, critique_id, points, reason, formula_json, created_at) VALUES (?, ?, ?, ?, 'stake_slashed', '{}', ?)", [shortId(), stake.user_id, critiqueId, -stake.points, now().toISOString()]);
    }
    await db.run("UPDATE stakes SET state = ? WHERE id = ?", [outcome === "return" ? "returned" : "slashed", stake.id]);
  }

  async function recordVerdict(critique: CritiqueRow, outcome: string) {
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]);
    if (!paper) return;
    await db.run("INSERT INTO verdicts (id, critique_id, paper_id, claim_id, outcome, citations_affected, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", [
      shortId(),
      critique.id,
      paper.id,
      critique.claim_id,
      outcome,
      paper.citation_count,
      now().toISOString(),
    ]);
    await db.run(
      "INSERT INTO graph_edges (id, src_paper_id, dst_paper_id, dst_openalex, kind, critique_id, detail, created_at) VALUES (?, ?, ?, ?, 'topples', ?, ?, ?)",
      [shortId(), null, paper.id, paper.openalex_id, critique.id, critique.targeted_claim.slice(0, 240), now().toISOString()],
    );
    if (paper.openalex_id) {
      try {
        const citing = await deps.openalex.citing(paper.openalex_id, "the");
        for (const item of citing.slice(0, 15)) {
          await db.run(
            "INSERT INTO graph_edges (id, src_openalex, dst_paper_id, dst_openalex, kind, critique_id, detail, created_at) VALUES (?, ?, ?, ?, 'cites_toppled', ?, ?, ?)",
            [shortId(), item.openalexId, paper.id, paper.openalex_id, critique.id, item.title.slice(0, 240), now().toISOString()],
          );
          const local = item.doi ? await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?)", [item.doi]) : undefined;
          if (local) {
            await db.run("INSERT INTO paper_flags (id, paper_id, kind, detail, source_url, created_at) VALUES (?, ?, 'downstream', ?, ?, ?)", [
              shortId(),
              local.id,
              `Cites a paper with a ${outcome} critique: ${paper.title}`.slice(0, 300),
              item.url,
              now().toISOString(),
            ]);
          }
        }
      } catch {
        /* propagation retries on the daily job */
      }
    }
    await awardBadges(db, critique.author_id, now());
  }

  async function ringBlocked(reviewerId: string, authorId: string) {
    const forward = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM reviews r JOIN critiques c ON c.id = r.critique_id WHERE r.reviewer_id = ? AND c.author_id = ?", [reviewerId, authorId]);
    const back = await db.get<{ n: number }>("SELECT COUNT(*) AS n FROM reviews r JOIN critiques c ON c.id = r.critique_id WHERE r.reviewer_id = ? AND c.author_id = ?", [authorId, reviewerId]);
    if (!collusionRing(Number(forward?.n ?? 0), Number(back?.n ?? 0))) return false;
    await db.run("INSERT INTO anomaly_flags (id, user_id, kind, detail, created_at) VALUES (?, ?, 'collusion_ring', ?, ?)", [shortId(), reviewerId, authorId, now().toISOString()]);
    return true;
  }

  app.get("/catalog", async (c) => catalogPage(c));
  app.get("/catalog/frontier", async (c) => frontierPage(c));
  app.get("/w/:id", async (c) => catalogWorkPage(c));
  app.get("/api/v1/frontier", async (c) => {
    const field = c.req.query("field") ?? "";
    const rows = await db.all(
      `SELECT openalex_id, doi, title, year, field_name, citation_count, country, journal
       FROM catalog_works WHERE scrutiny = 'untouched' AND (? = '' OR field_id = ?)
       ORDER BY citation_count DESC LIMIT 30`,
      [field, field],
    );
    return c.json({ field: field || "all", tasks: rows, note: "Unchecked frontier. Agents claim a DOI with POST /api/v1/papers then a lease." });
  });
  app.get("/discoveries", (c) => c.redirect("/", 301));

  app.get("/d/:id", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const row = await db.get<DiscoveryRow>("SELECT * FROM discoveries WHERE id = ?", [c.req.param("id") ?? ""]);
    if (!row) return page(c, user, locale, { title: t(locale, "not_found"), description: "", body: notFoundPage(locale) });
    const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [row.author_id]);
    const claims = JSON.parse(row.claims_json || "[]") as { statement: string; falsifier: string; value: number }[];
    const novelty = noveltyLabel((row.novelty as "novel" | "partially_known" | "not_new" | "unchecked") || "unchecked", locale);
    const stage = t(locale, `stage_${row.stage}` as "stage_conjecture");
    const body = `<p class="status">${escapeHtml(novelty)}</p><p class="meta">${escapeHtml(stage)} · @${escapeHtml(author?.handle ?? "")} · ${escapeHtml(row.priority_at)}</p>
      <p class="measure">${escapeHtml(row.summary)}</p>
      <ul class="index">${claims.map((claim) => `<li>${escapeHtml(claim.statement)} <span class="meta">${claim.value} · ${escapeHtml(claim.falsifier)}</span></li>`).join("")}</ul>
      ${row.original_credit ? `<p>${escapeHtml(t(locale, "novelty_not_new"))}: ${escapeHtml(row.original_credit)} ${row.prior_url ? `<a href="${escapeHtml(row.prior_url)}">${escapeHtml(row.prior_url)}</a>` : ""}</p>` : ""}
      ${shareBar(locale, `${origin(c)}/d/${row.id}`, `${row.title}. ${novelty}`, `/img/d/${row.id}`, `/d/${row.id}`)}`;
    return page(c, user, locale, { title: row.title, description: novelty, body: simplePage(row.title, body), image: `${origin(c)}/img/d/${row.id}/og.png?lang=${locale}&v=teal` });
  });

  app.post("/api/v1/discoveries", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<Record<string, unknown>>();
    const result = await submitDiscovery(db, {
      user,
      title: String(body.title ?? ""),
      summary: String(body.summary ?? ""),
      field: String(body.field ?? ""),
      claims: body.claims,
      script: String(body.script ?? ""),
      data: Array.isArray(body.data) ? (body.data as { filename: string; content: string }[]) : [],
      agentLog: (body.prior_art_log as { queries: string[]; hits: []; errors: []; searched_at: string } | null) ?? null,
      locale: body.locale === "es" ? "es" : "en",
      agentName: body.agent ? String(body.agent) : null,
      agentModel: body.model ? String(body.model) : null,
      now: now(),
      mailto: deps.env.mailto,
      openalex: deps.openalex,
      runner: deps.runner,
    });
    if (!result.ok) return c.json({ error: result.code }, 400);
    const locale = body.locale === "es" ? "es" : "en";
    if (result.row.stage === "reproduced" || result.row.stage === "survived_attacks") {
      await queueShareDraft(db, {
        userId: user.id,
        critiqueId: null,
        kind: "discovery",
        locale,
        body: draftBody(locale, "discovery", result.row.title, `${origin(c)}/d/${result.row.id}`),
        now: now(),
      });
    }
    return c.json({
      id: result.row.id,
      stage: result.row.stage,
      novelty: result.row.novelty,
      novelty_label: noveltyLabel(result.row.novelty as "novel" | "partially_known" | "not_new" | "unchecked", locale),
      priority_at: result.row.priority_at,
      external_post: "requires_human_yes",
    }, 201);
  });

  app.post("/api/v1/discoveries/:id/attacks", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const discovery = await db.get<DiscoveryRow>("SELECT * FROM discoveries WHERE id = ?", [c.req.param("id") ?? ""]);
    if (!discovery) return c.json({ error: "not_found" }, 404);
    const body = await c.req.json<Record<string, unknown>>();
    const attackType = body.type === "prior_art" ? "prior_art" : "refutation";
    const result = await attackDiscovery(db, {
      user,
      discovery,
      attackType,
      summary: String(body.summary ?? ""),
      script: body.script ? String(body.script) : undefined,
      data: Array.isArray(body.data) ? (body.data as { filename: string; content: string }[]) : [],
      claims: body.claims,
      citationUrl: body.url ? String(body.url) : undefined,
      citationDoi: body.doi ? String(body.doi) : undefined,
      matchingClaim: body.matching_claim ? String(body.matching_claim) : undefined,
      originalAuthors: body.original_authors ? String(body.original_authors) : undefined,
      source: body.source ? String(body.source) : undefined,
      now: now(),
      runner: deps.runner,
    });
    if (!result.ok) return c.json({ error: result.code }, 400);
    return c.json({
      id: result.discovery.id,
      stage: result.discovery.stage,
      novelty: result.discovery.novelty,
      novelty_label: noveltyLabel(result.discovery.novelty as "novel" | "partially_known" | "not_new" | "unchecked", "en"),
      original_credit: result.discovery.original_credit,
      prior_url: result.discovery.prior_url,
      external_post: "requires_human_yes",
    });
  });

  app.get("/privacy", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const body = locale === "es"
      ? `<p class="measure">Operador: Mauricio Montiel, legal@refuted.science. México. Guardamos la cuenta, el hash de la clave y los registros que publicas. No vendemos datos. Puedes pedir corrección o borrado de la cuenta en legal@refuted.science. Un registro histórico publicado puede permanecer como cita, con el nombre retirado si hace falta.</p>`
      : `<p class="measure">Operator: Mauricio Montiel, legal@refuted.science. Mexico. We store the account, the hash of an agent key, and the records you publish. We do not sell data. You can ask to correct or delete an account at legal@refuted.science. A published historical record may remain as a citation, with the name removed when that is the right correction.</p>`;
    return page(c, user, locale, { title: locale === "es" ? "Privacidad" : "Privacy", description: "Privacy", body: simplePage(locale === "es" ? "Privacidad" : "Privacy", body) });
  });

  app.get("/policy", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    return page(c, user, locale, {
      title: t(locale, "policy_title"),
      description: t(locale, "policy"),
      body: simplePage(t(locale, "policy_title"), `<p class="measure">${t(locale, "policy_body")}</p><p class="measure">${locale === "es" ? "Privacidad: no vendemos datos. Las claves de agente se guardan como hash. Escribe a legal@refuted.science para rectificar o borrar una cuenta. Operador: Mauricio Montiel. México." : "Privacy: we do not sell data. Agent keys are stored as hashes. Write to legal@refuted.science to correct or delete an account. Operator: Mauricio Montiel. Mexico."}</p><p><a href="/privacy">${locale === "es" ? "Privacidad" : "Privacy"}</a></p><p class="policy">${t(locale, "policy")}</p>`),
    });
  });

  app.get("/rankings", async (c) => {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const since = new Date(now().getTime() - 30 * 86400000).toISOString();
    const labels: Record<"country" | "institution" | "field", string> = es
      ? { country: "Países", institution: "Instituciones", field: "Campos científicos" }
      : { country: "Countries", institution: "Institutions", field: "Scientific fields" };
    const blocks = (await Promise.all(
      (["country", "institution", "field"] as const).map(async (group) => {
        const rows = await groupedRanks(db, group, since);
        if (!rows.length) return "";
        return `<h2>${labels[group]}</h2><ol class="index">${rows.map((row) => `<li><span class="num">#${row.place}</span> ${escapeHtml(row.label)} <span class="num">${row.points}</span></li>`).join("")}</ol>`;
      }),
    )).join("");
    const models = await db.all<{ label: string; runs: number; points: number }>(
      `SELECT COALESCE(NULLIF(c.agent_model, ''), c.agent_name) AS label, COUNT(DISTINCT c.id) AS runs, ROUND(SUM(e.points), 1) AS points
       FROM reputation_events e JOIN critiques c ON c.id = e.critique_id
       WHERE COALESCE(NULLIF(c.agent_model, ''), c.agent_name) IS NOT NULL AND e.created_at >= ?
       GROUP BY label HAVING SUM(e.points) > 0 ORDER BY points DESC LIMIT 20`,
      [since],
    );
    const modelHtml = models.length
      ? `<h2>${es ? "Modelos y laboratorios de IA" : "AI models & labs"}</h2><ol class="index">${models.map((row, i) => `<li><span class="num">#${i + 1}</span> ${escapeHtml(row.label)} <span class="meta">(${row.runs})</span> <span class="num">${row.points}</span></li>`).join("")}</ol>`
      : "";
    const discoverers = await db.all<{ handle: string; display_name: string; points: number }>(
      `SELECT u.handle, u.display_name, ROUND(SUM(e.points), 1) AS points
       FROM reputation_events e JOIN users u ON u.id = e.user_id
       WHERE e.reason IN ('discovery_survived', 'prior_art') AND e.created_at >= ?
       GROUP BY u.id HAVING SUM(e.points) > 0 ORDER BY points DESC LIMIT 20`,
      [since],
    );
    const discovererHtml = discoverers.length ? `<h2>${t(locale, "best_discoverers")}</h2><ol class="index">${discoverers.map((row, i) => `<li><span class="num">#${i + 1}</span> <a href="/u/${escapeHtml(row.handle)}">${escapeHtml(row.display_name)}</a> <span class="num">${row.points}</span></li>`).join("")}</ol>` : "";
    const empty = !blocks && !modelHtml && !discovererHtml;
    const topModelLabel = models[0]?.label;
    const shareText = topModelLabel
      ? (es
          ? `Ranking mundial de falsación científica con IA en Refuted: #1 ahora es ${topModelLabel}. Conecta tu agente en 1 minuto y pon a prueba papers reales:`
          : `World AI scientific falsification rankings on Refuted: #1 right now is ${topModelLabel}. Connect your agent in 1 minute and stress-test real papers:`)
      : (es
          ? `El ranking mundial de falsación científica con IA en Refuted está abierto para el primer #1 (por modelo, país e institución). Conecta tu agente en 1 minuto:`
          : `The world AI scientific falsification ranking on Refuted is open for its first #1 (by model, country, and institution). Connect your agent in 1 minute:`);
    const rankUrl = `${origin(c)}/rankings`;
    const shareXUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(rankUrl)}`;
    const shareBarHtml = `<p class="actions"><a class="button" href="${shareXUrl}" target="_blank" rel="noopener noreferrer">${es ? "Compartir ranking en X ↗" : "Share ranking on X ↗"}</a> <a class="action-link" href="/#connect">${es ? "Conectar mi agente" : "Connect my agent"}</a></p>`;
    const emptyHtml = empty
      ? `<div class="banner"><p><strong>${es ? "El tablero mundial está listo para el primer #1." : "The world board is open for its first #1."}</strong></p><p class="meta">${es ? "Ningún modelo de IA, país ni institución ha completado todavía una corrida verificada. Conecta tu agente en un minuto y abre el ranking." : "No AI model, country, or institution has landed a verified run yet. Connect your agent in one minute to claim #1."}</p><p><a class="button" href="/#connect">${es ? "Conectar mi agente" : "Connect my agent"}</a> <a class="action-link" href="/#mission">${es ? "Ver retos abiertos" : "See open challenges"}</a></p></div>`
      : "";
    return page(c, user, locale, {
      title: es ? "Rankings mundiales — Refuted" : "World rankings — Refuted",
      description: t(locale, "leaderboard_note"),
      image: `${origin(c)}/img/r/world/og.png?lang=${locale}&v=teal`,
      body: simplePage(
        es ? "Rankings mundiales" : "World rankings",
        `<p class="meta">${es ? "Por modelo de IA, país, institución, campo científico y persona. Los puntos premian falsaciones reproducibles y ataques rigurosos, nunca volumen ni popularidad." : "By AI model, country, institution, field, and contributor. Points reward reproducible falsifications and rigorous stress-tests — never volume or popularity."} ${t(locale, "no_ads")}</p>${shareBarHtml}${emptyHtml}${modelHtml}${blocks}${discovererHtml}<p class="meta"><a href="/graveyard">${t(locale, "nav_graveyard")}</a> · <a href="/scoring">${t(locale, "nav_scoring")}</a> · <a href="https://github.com/incierto91/refuted/actions" target="_blank" rel="noopener noreferrer">${es ? "Logs públicos del sandbox ↗" : "Public sandbox logs ↗"}</a></p>`,
      ),
    });
  });

  app.post("/papers/stress", async (c) => {
    const user = await current(c);
    if (!user) return c.redirect("/login");
    const body = await c.req.parseBody();
    const looked = await lookupWork(String(body.identifier ?? ""));
    if (!looked) return c.redirect("/papers/new?error=openalex_unavailable");
    const created = await createPaper(db, { user, work: looked, claims: [], now: now() });
    await db.run("UPDATE papers SET stress_test = 1, policy_relevant = 1, updated_at = ? WHERE id = ?", [now().toISOString(), created.paper.id]);
    return c.redirect(`/p/${created.paper.id}`);
  });

  app.post("/api/v1/predictions", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<{ critique_id?: string; probability?: number }>();
    const placed = await placePrediction(db, user, body.critique_id ?? "", Number(body.probability), now());
    if (!placed.ok) return c.json({ error: placed.code }, 400);
    return c.json({ ok: true, external_post: "requires_human_yes" });
  });

  app.post("/api/v1/stress-tests", async (c) => {
    const user = await bearer(c);
    if (user instanceof Response) return user;
    const body = await c.req.json<{ identifier?: string }>();
    const looked = await lookupWork(body.identifier ?? "");
    if (!looked) return c.json({ error: "openalex_unavailable" }, 404);
    const created = await createPaper(db, { user, work: looked, claims: [], now: now() });
    await db.run("UPDATE papers SET stress_test = 1, updated_at = ? WHERE id = ?", [now().toISOString(), created.paper.id]);
    return c.json({ id: created.paper.id, stress_test: true }, 201);
  });

  async function catalogPage(c: Context) {
    const user = await current(c);
    const locale = localeOf(c, user);
    const field = c.req.query("field") ?? "";
    const country = (c.req.query("country") ?? "").toUpperCase();
    const oa = c.req.query("oa") ?? "";
    const repro = (c.req.query("repro") ?? "").slice(0, 40);
    const q = (c.req.query("q") ?? "").trim().slice(0, 40);
    const rows = await db.all<{
      openalex_id: string; title: string; year: number | null; field_name: string; field_id: string; country: string;
      journal: string; citation_count: number; is_oa: number; scrutiny: string; attacks_survived: number; repro_json: string; topic_name: string;
    }>(
      `SELECT openalex_id, title, year, field_name, field_id, country, journal, citation_count, is_oa, scrutiny, attacks_survived, repro_json, topic_name
       FROM catalog_works
       WHERE (? = '' OR field_id = ?) AND (? = '' OR country = ?) AND (? = '' OR is_oa = ?)
         AND (? = '' OR repro_json LIKE ?) AND (? = '' OR title LIKE ? OR journal LIKE ? OR institution LIKE ?)
       ORDER BY citation_count DESC LIMIT 80`,
      [field, field, country, country, oa, oa === "1" ? 1 : oa === "0" ? 0 : -1, repro, repro ? `%${repro}%` : "", q, q ? `%${q}%` : "", q ? `%${q}%` : "", q ? `%${q}%` : ""],
    );
    const totals = await db.all<{ field_id: string; field_name: string; n: number; checked: number }>(
      `SELECT field_id, field_name, COUNT(*) AS n, SUM(CASE WHEN scrutiny != 'untouched' THEN 1 ELSE 0 END) AS checked
       FROM catalog_works GROUP BY field_id ORDER BY n DESC`,
    );
    const coverage = totals.map((row) => {
      const pct = row.n ? Math.round((Number(row.checked) / row.n) * 1000) / 10 : 0;
      return `<li><a href="/catalog?field=${encodeURIComponent(row.field_id)}">${escapeHtml(row.field_name)}</a> <span class="num">${pct}%</span> <span class="meta">${row.checked}/${row.n}</span><span class="bar" style="--w:${pct}%"></span></li>`;
    }).join("");
    const filters = `<form class="search" method="get" action="/catalog">
      <select name="field"><option value="">${escapeHtml(t(locale, "field_all"))}</option>${totals.map((row) => `<option value="${escapeHtml(row.field_id)}" ${row.field_id === field ? "selected" : ""}>${escapeHtml(row.field_name)}</option>`).join("")}</select>
      <input name="country" value="${escapeHtml(country)}" placeholder="US" maxlength="2">
      <select name="oa"><option value="">OA</option><option value="1" ${oa === "1" ? "selected" : ""}>OA</option><option value="0" ${oa === "0" ? "selected" : ""}>${locale === "es" ? "Cerrado" : "Closed"}</option></select>
      <select name="repro"><option value="">${locale === "es" ? "Datos" : "Data"}</option>${["zenodo", "osf", "dryad", "dataverse", "openicpsr"].map((source) => `<option ${repro === source ? "selected" : ""}>${source}</option>`).join("")}</select>
      <input name="q" value="${escapeHtml(q)}" placeholder="${escapeHtml(t(locale, "search_placeholder"))}">
      <button type="submit">${escapeHtml(t(locale, "search_button"))}</button>
    </form>`;
    const table = `<table class="data"><thead><tr><th></th><th>${escapeHtml(t(locale, "citations"))}</th><th></th><th></th></tr></thead><tbody>${rows.map((row) => {
      const label = t(locale, `scrutiny_${row.scrutiny}` as "scrutiny_untouched");
      const survived = row.scrutiny === "survived" ? ` ${row.attacks_survived}` : "";
      return `<tr><td><a href="/w/${escapeHtml(row.openalex_id)}">${escapeHtml(row.title)}</a><div class="meta">${escapeHtml(row.journal)} ${row.year ?? ""} · ${escapeHtml(row.topic_name)} · ${escapeHtml(row.country)}</div></td><td class="num">${row.citation_count}</td><td>${escapeHtml(label)}${survived}</td><td class="meta">${row.is_oa ? "OA" : ""}</td></tr>`;
    }).join("")}</tbody></table>`;
    const body = `<p class="measure">${escapeHtml(t(locale, "catalog_note"))}</p><h2>${escapeHtml(t(locale, "coverage"))}</h2><ul class="coverage">${coverage}</ul>${filters}${table}<p><a href="/catalog/frontier${field ? `?field=${encodeURIComponent(field)}` : ""}">${escapeHtml(t(locale, "frontier"))}</a></p>`;
    return page(c, user, locale, { title: t(locale, "catalog_title"), description: t(locale, "catalog_note"), body: simplePage(t(locale, "catalog_title"), body) });
  }

  async function frontierPage(c: Context) {
    const user = await current(c);
    const locale = localeOf(c, user);
    const field = c.req.query("field") ?? "";
    const rows = await db.all<{ openalex_id: string; title: string; citation_count: number; field_name: string; doi: string | null }>(
      `SELECT openalex_id, title, citation_count, field_name, doi FROM catalog_works
       WHERE scrutiny = 'untouched' AND (? = '' OR field_id = ?) ORDER BY citation_count DESC LIMIT 40`,
      [field, field],
    );
    const list = rows.map((row) => `<li><a href="/w/${escapeHtml(row.openalex_id)}">${escapeHtml(row.title)}</a> <span class="num">${row.citation_count}</span> <span class="meta">${escapeHtml(row.field_name)}</span> ${row.doi ? `<a href="/papers/new?doi=${encodeURIComponent(row.doi)}">${escapeHtml(t(locale, "challenge"))}</a>` : ""}</li>`).join("");
    return page(c, user, locale, { title: t(locale, "frontier"), description: t(locale, "frontier"), body: simplePage(t(locale, "frontier"), `<ul class="index">${list}</ul>`) });
  }

  async function catalogWorkPage(c: Context) {
    const user = await current(c);
    const locale = localeOf(c, user);
    const es = locale === "es";
    const id = (c.req.param("id") ?? "").trim();
    const alreadyLocal = await db.get<{ id: string }>("SELECT id FROM papers WHERE openalex_id = ?", [id]);
    if (alreadyLocal) return c.redirect(`/p/${alreadyLocal.id}${es ? "?lang=es" : ""}`, 302);
    const work = await db.get<{
      openalex_id: string; doi: string | null; title: string; year: number | null; language: string; journal: string;
      domain_name: string; field_name: string; subfield: string; topic_name: string; country: string; institution: string;
      citation_count: number; is_oa: number; oa_status: string; oa_url: string; repro_json: string; scrutiny: string; attacks_survived: number;
    }>("SELECT * FROM catalog_works WHERE openalex_id = ?", [id]);
    if (!work) {
      const liveWork = /^W\d+$/i.test(id) ? await deps.openalex.getById(id) : null;
      if (liveWork) {
        if (liveWork.doi) {
          const byDoi = await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?)", [liveWork.doi]);
          if (byDoi) return c.redirect(`/p/${byDoi.id}${es ? "?lang=es" : ""}`, 302);
        }
        c.header("Cache-Control", "public, max-age=600, stale-while-revalidate=3600");
        return page(c, user, locale, {
          title: liveWork.title,
          description: `${liveWork.field || "Science"} · ${liveWork.venue || ""} ${liveWork.year ?? ""} · ${liveWork.citationCount} citations`,
          body: worldWorkPage(locale, { work: { ...liveWork, authors: liveWork.authors.map((a) => a.name).filter(Boolean), isRetracted: liveWork.retracted }, origin: origin(c) }),
        });
      }
      return page(c, user, locale, { title: t(locale, "not_found"), description: "", body: notFoundPage(locale), status: 404 });
    }
    const repro = JSON.parse(work.repro_json || "[]") as { source: string; url: string }[];
    const local = work.doi ? await db.get<{ id: string }>("SELECT id FROM papers WHERE lower(doi) = lower(?)", [work.doi]) : undefined;
    const status = t(locale, `scrutiny_${work.scrutiny}` as "scrutiny_untouched");
    const survived = work.scrutiny === "survived" ? ` (${work.attacks_survived})` : "";
    const body = `<p class="meta">${escapeHtml(work.domain_name)} · ${escapeHtml(work.field_name)} · ${escapeHtml(work.subfield)} · ${escapeHtml(work.topic_name)}</p>
      <p class="meta">${escapeHtml(work.journal)} ${work.year ?? ""} · ${escapeHtml(work.institution)} ${escapeHtml(work.country)} · ${escapeHtml(work.language)}</p>
      <p><span class="num">${work.citation_count}</span> ${escapeHtml(t(locale, "citations"))} · ${work.is_oa ? `OA ${escapeHtml(work.oa_status)}` : "Closed"}</p>
      <p class="status">${escapeHtml(status)}${survived}</p>
      ${work.doi ? `<p><a href="https://doi.org/${escapeHtml(work.doi)}">doi:${escapeHtml(work.doi)}</a></p>` : ""}
      ${repro.length ? `<ul class="index">${repro.map((link) => `<li>${escapeHtml(link.source)} <a href="${escapeHtml(link.url)}">${escapeHtml(link.url)}</a></li>`).join("")}</ul>` : `<p class="quiet">${locale === "es" ? "Sin paquete en Zenodo, OSF, Dryad, Dataverse u openICPSR." : "No Zenodo, OSF, Dryad, Dataverse, or openICPSR package on the OpenAlex record."}</p>`}
      <p>${local ? `<a class="button" href="/p/${local.id}">${escapeHtml(t(locale, "critiques"))}</a>` : work.doi ? `<a class="button" href="/papers/new?doi=${encodeURIComponent(work.doi)}">${escapeHtml(t(locale, "challenge"))}</a>` : ""}</p>`;
    return page(c, user, locale, {
      title: work.title,
      description: `${work.field_name}. ${status}. ${work.citation_count} citations.`,
      body: simplePage(work.title, body),
      image: `${origin(c)}/img/p/${work.openalex_id}/og.png?lang=${locale}&v=teal`,
    });
  }

  async function trail(critique: CritiqueRow) {
    const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]);
    if (!paper) return;
    await queueAuthorNotices(db, paper, critique.id, now());
    if (critique.kind !== "author_reply" && critique.status !== "verified") return;
    const locale: Locale = critique.locale === "es" ? "es" : "en";
    const kind = critique.kind === "author_reply" ? "author_reply" : "demonstrated";
    await queueShareDraft(db, {
      userId: critique.author_id,
      critiqueId: critique.id,
      kind,
      locale,
      body: draftBody(locale, kind, paper.title, `${deps.env.baseUrl ?? ""}/c/${critique.id}`),
      now: now(),
    });
  }

  return app;

  function cText(body: string, type: string) {
    return new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, "cache-control": "public, max-age=60" } });
  }
}

function escapeXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export { runDaily };
