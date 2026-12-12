import type { Db } from "../db/index";
import type { Locale } from "../brand";
import { statementFidelity } from "../lib/fidelity";
import { citationVelocity, originalityDecision, type OpenAlexClient, type OpenAlexWork, type PriorArt } from "../lib/openalex";
import { settleRun, validatePackage, type ReproPackage, type ReproRunner } from "../lib/repro";
import {
  BASE_POINTS,
  CALIBRATION_MIN_N,
  EVIDENCE_WEIGHT,
  FAMOUS_CITATION_BAR,
  FIELD_SPECIALIST_BAR,
  REVIEWER_REPUTATION_BAR,
  brierScore,
  canMarkDemonstrated,
  critiquePoints,
  decayedReputation,
  formulaRecord,
  overturnPenalty,
  reviewConflict,
  reviewerHoldPoints,
  round1,
  survivalBonus,
  type EvidenceLevel,
} from "../lib/scoring";
import { isEvidenceLevel, isFlawType, type Status } from "../lib/status";
import { daysBetween, safeHttpUrl, shortId } from "../lib/text";
import { shardOf, taskPriority } from "../lib/scale";
import { draftBody, queueAuthorNotices, queueShareDraft } from "./product";

export type UserRow = {
  id: string;
  handle: string;
  display_name: string;
  email: string | null;
  orcid: string | null;
  affiliation: string;
  bio: string;
  role: string;
  locale: string;
  is_demo: number;
  collaborator_handles: string;
  github?: string;
  reputation: number;
  provisional_reputation: number;
  brier_sum: number;
  brier_n: number;
  last_earned_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PaperRow = {
  id: string;
  openalex_id: string | null;
  doi: string | null;
  title: string;
  authors_json: string;
  venue: string;
  year: number | null;
  citation_count: number;
  counts_by_year_json: string;
  citation_velocity: number;
  abstract: string;
  field: string;
  field_id: string;
  landing_url: string;
  is_retracted: number;
  is_fixture: number;
  stress_test?: number;
  seen_citing_json: string;
  metadata_refreshed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CritiqueRow = {
  id: string;
  paper_id: string;
  parent_id: string | null;
  claim_id: string | null;
  author_id: string;
  kind: string;
  targeted_claim: string;
  flaw_type: string;
  technical_explanation: string;
  plain_summary: string;
  original_result: string;
  corrected_result: string;
  evidence_level: string;
  confidence: number | null;
  status: string;
  rejection_reason: string;
  locale: string;
  coi_declaration: string;
  agent_name: string | null;
  agent_model: string | null;
  discovery: string;
  rerun_passed: number;
  red_team_cleared: number;
  points_awarded: number;
  brier_outcome: number | null;
  human_review_required?: number;
  cache_hit?: number;
  fingerprint?: string;
  prescreen_json: string;
  run_json: string;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
};

export type EvidenceInput = { url: string; label: string; kind: string };

export type Fail = { ok: false; code: string; status: number };
export type Ok<T> = { ok: true } & T;

const PRIOR_RE = /replicat|comment|reply|reanalysis|re-analysis|corrigend|critique|response to|respuesta|réplica|comentari/i;

export async function hitRate(db: Db, userId: string, action: string, limit: number, windowSec: number, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - windowSec * 1000).toISOString();
  const row = await db.get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM rate_events WHERE user_id = ? AND action = ? AND created_at >= ?",
    [userId, action, since],
  );
  if ((row?.n ?? 0) >= limit) return false;
  await db.run("INSERT INTO rate_events (user_id, action, created_at) VALUES (?, ?, ?)", [userId, action, now.toISOString()]);
  return true;
}

export async function logActivity(
  db: Db,
  row: { paperId?: string | null; critiqueId?: string | null; actorId?: string | null; kind: string; en: string; es: string; now: Date },
) {
  await db.run(
    `INSERT INTO activity (id, paper_id, critique_id, actor_id, kind, summary_en, summary_es, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [shortId(), row.paperId ?? null, row.critiqueId ?? null, row.actorId ?? null, row.kind, row.en, row.es, row.now.toISOString()],
  );
}

async function addFlag(db: Db, paperId: string, kind: string, detail: string, sourceUrl: string, now: Date) {
  const existing = await db.get<{ id: string }>(
    "SELECT id FROM paper_flags WHERE paper_id = ? AND kind = ? AND detail = ? AND resolved_at IS NULL",
    [paperId, kind, detail],
  );
  if (existing) return false;
  await db.run(
    "INSERT INTO paper_flags (id, paper_id, kind, detail, source_url, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [shortId(), paperId, kind, detail, sourceUrl, now.toISOString()],
  );
  return true;
}

export async function ensureDemoUsers(db: Db, now: Date): Promise<void> {
  const demos = [
    ["demo.contributor", "Demo Contributor", "member"],
    ["demo.reviewer", "Demo Reviewer", "reviewer"],
    ["demo.author", "Demo Author Slot", "member"],
  ] as const;
  for (const [handle, name, role] of demos) {
    const existing = await db.get("SELECT id FROM users WHERE handle = ?", [handle]);
    if (existing) continue;
    const ts = now.toISOString();
    await db.run(
      `INSERT INTO users (id, handle, display_name, affiliation, bio, role, is_demo, locale, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'en', ?, ?)`,
      [
        shortId(),
        handle,
        name,
        "Refuted demonstration",
        "Labeled demonstration account. Not a real researcher.",
        role,
        ts,
        ts,
      ],
    );
  }
}

async function rememberTask(db: Db, paper: PaperRow, hasClaim: boolean, now: Date) {
  const score = taskPriority({
    citations: paper.citation_count,
    hasAbstract: paper.abstract.length > 40,
    hasClaim,
    openAccess: Boolean(paper.landing_url),
  });
  const shard = shardOf(paper.id);
  const policy = Number((paper as PaperRow & { policy_relevant?: number }).policy_relevant ?? 0);
  const altmetric = Number((paper as PaperRow & { altmetric_score?: number }).altmetric_score ?? 0);
  const priority = Math.round(score.priority * (policy ? 1.25 : 1) * (1 + Math.min(Math.max(altmetric, 0), 200) / 200) * 1000) / 1000;
  const ts = now.toISOString();
  await db.run("UPDATE papers SET shard = ? WHERE id = ?", [shard, paper.id]);
  const existing = await db.get<{ id: string }>("SELECT id FROM tasks WHERE paper_id = ?", [paper.id]);
  if (existing) {
    await db.run(
      "UPDATE tasks SET shard = ?, impact = ?, tractability = ?, data_availability = ?, priority = ?, updated_at = ? WHERE paper_id = ?",
      [shard, score.impact, score.tractability, score.dataAvailability, priority, ts, paper.id],
    );
    return;
  }
  await db.run(
    `INSERT INTO tasks (id, paper_id, shard, impact, tractability, data_availability, priority, status, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
    [shortId(), paper.id, shard, score.impact, score.tractability, score.dataAvailability, priority, ts],
  );
}

export async function createPaper(
  db: Db,
  input: { user: UserRow | null; work: OpenAlexWork; claims: string[]; now: Date },
): Promise<Ok<{ paper: PaperRow; created: boolean }>> {
  const doi = input.work.doi;
  if (doi) {
    const existing = await db.get<PaperRow>("SELECT * FROM papers WHERE lower(doi) = lower(?)", [doi]);
    if (existing) return { ok: true, paper: existing, created: false };
  }
  if (input.work.openalexId) {
    const existing = await db.get<PaperRow>("SELECT * FROM papers WHERE openalex_id = ?", [input.work.openalexId]);
    if (existing) return { ok: true, paper: existing, created: false };
  }
  const id = shortId();
  const ts = input.now.toISOString();
  const velocity = citationVelocity(input.work.countsByYear, input.now.getUTCFullYear());
  await db.run(
    `INSERT INTO papers (
      id, openalex_id, doi, title, authors_json, venue, year, citation_count, counts_by_year_json,
      citation_velocity, abstract, field, field_id,       landing_url, is_retracted, is_fixture, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.work.openalexId || null,
      doi,
      input.work.title,
      JSON.stringify(input.work.authors),
      input.work.venue,
      input.work.year,
      input.work.citationCount,
      JSON.stringify(input.work.countsByYear),
      velocity,
      input.work.abstract,
      input.work.field,
      input.work.fieldId,
      input.work.landingUrl,
      input.work.retracted ? 1 : 0,
      doi?.startsWith("10.5555/") ? 1 : 0,
      input.user?.id ?? null,
      ts,
      ts,
    ],
  );
  let position = 1;
  for (const statement of input.claims.map((c) => c.trim()).filter(Boolean).slice(0, 6)) {
    await db.run("INSERT INTO claims (id, paper_id, position, statement, created_at) VALUES (?, ?, ?, ?, ?)", [
      shortId(),
      id,
      position,
      statement,
      ts,
    ]);
    position += 1;
  }
  await db.run("UPDATE papers SET topic_id = ?, topic_name = ?, subfield = ?, oa_url = ? WHERE id = ?", [
    input.work.topicId || "",
    input.work.topicName || "",
    input.work.subfield || "",
    input.work.oaUrl || "",
    id,
  ]);
  await logActivity(db, {
    paperId: id,
    actorId: input.user?.id,
    kind: "paper_added",
    en: `Paper added: ${input.work.title}`,
    es: `Paper añadido: ${input.work.title}`,
    now: input.now,
  });
  const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [id]);
  if (paper) await rememberTask(db, paper, input.claims.length > 0, input.now);
  return { ok: true, paper: paper!, created: true };
}

type SubmitInput = {
  user: UserRow;
  paper: PaperRow;
  parent?: CritiqueRow | null;
  kind: "critique" | "counter" | "author_reply";
  claimId?: string | null;
  targetedClaim: string;
  flawType: string;
  technical: string;
  plain: string;
  originalResult: string;
  correctedResult: string;
  evidenceLevel: string;
  confidence: number | null;
  coi: string;
  locale: Locale;
  evidence: EvidenceInput[];
  pkg?: unknown;
  agentName?: string | null;
  agentModel?: string | null;
  idempotencyKey?: string | null;
  requireLease?: boolean;
  now: Date;
  prescreen: {
    checkOriginality(openalexId: string | null): Promise<{ error?: string; prior: PriorArt[] }>;
  };
  runner: ReproRunner;
};

function fail(code: string, status = 400): Fail {
  return { ok: false, code, status };
}

export async function submitCritique(db: Db, input: SubmitInput): Promise<Fail | Ok<{ critique: CritiqueRow }>> {
  if (input.idempotencyKey) {
    const existing = await db.get<CritiqueRow>(
      "SELECT * FROM critiques WHERE author_id = ? AND idempotency_key = ?",
      [input.user.id, input.idempotencyKey],
    );
    if (existing) return { ok: true, critique: existing };
  }
  const allowed = await hitRate(db, input.user.id, "submit", 8, 3600, input.now);
  if (!allowed) return fail("rate_limited", 429);

  if (input.kind === "author_reply") return submitReply(db, input);
  if (input.kind === "counter" && !input.parent) return fail("not_found", 404);
  if (input.parent && input.parent.paper_id !== input.paper.id) return fail("not_found", 404);

  const claim = input.targetedClaim.trim();
  if (claim.length < 12) return fail("claim_required");
  if (!isFlawType(input.flawType)) return fail("bad_flaw");
  if (!isEvidenceLevel(input.evidenceLevel)) return fail("bad_level");
  if (input.technical.trim().length < 40 || input.plain.trim().length < 40) return fail("text_too_short");
  if (!input.coi.trim()) return fail("coi_required");
  if (input.confidence === null || input.confidence < 0 || input.confidence > 1 || Number.isNaN(input.confidence)) {
    return fail("bad_confidence");
  }
  const links = cleanLinks(input.evidence);
  if (links.length === 0) return fail("evidence_required");

  if (input.requireLease) {
    const leaseOk = await holdsLease(db, input.user.id, input.paper.id, input.claimId ?? null, input.now);
    if (!leaseOk) return fail("lease_required", 409);
  }

  const claims = await db.all<{ statement: string }>("SELECT statement FROM claims WHERE paper_id = ?", [input.paper.id]);
  const corpus = [input.paper.abstract, input.paper.title, ...claims.map((c) => c.statement)].join("\n");
  const fidelity = statementFidelity(claim, corpus);

  const pkgResult = validatePackage(input.pkg);
  const ts = input.now.toISOString();
  const id = shortId();
  await db.run(
    `INSERT INTO critiques (
      id, paper_id, parent_id, claim_id, author_id, kind, targeted_claim, flaw_type,
      technical_explanation, plain_summary, original_result, corrected_result, evidence_level,
      confidence, status, locale, coi_declaration, agent_name, agent_model, discovery,
      idempotency_key, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, 'original', ?, ?, ?)`,
    [
      id,
      input.paper.id,
      input.parent?.id ?? null,
      input.claimId ?? null,
      input.user.id,
      input.kind,
      claim,
      input.flawType,
      input.technical.trim(),
      input.plain.trim(),
      input.originalResult.trim(),
      input.correctedResult.trim(),
      input.evidenceLevel,
      input.confidence,
      input.locale,
      input.coi.trim(),
      input.agentName ?? null,
      input.agentModel ?? null,
      input.idempotencyKey ?? null,
      ts,
      ts,
    ],
  );
  for (const link of links) {
    await db.run("INSERT INTO evidence_links (id, critique_id, url, label, kind) VALUES (?, ?, ?, ?, ?)", [
      shortId(),
      id,
      link.url,
      link.label,
      link.kind,
    ]);
  }

  let status: Status = "submitted";
  let reason = "";
  let rerun = 0;
  let prescreen: Record<string, unknown> = {
    fidelity,
    codeRunStub: {
      stub: true,
      note: "Linked-code execution outside the reproducibility package is not run yet. The package runner is the checker.",
    },
  };
  let runJson: Record<string, unknown> = {};

  if (!fidelity.ok) {
    status = "misstated";
    reason = "misstated";
  } else if (input.paper.openalex_id) {
    const art = await input.prescreen.checkOriginality(input.paper.openalex_id);
    prescreen = { ...prescreen, prior: art.prior, priorError: art.error ?? null };
    if (!art.error) {
      const decision = originalityDecision(art.prior);
      if (!decision.original) {
        status = "non_original";
        reason = "non_original";
        prescreen.matches = decision.matches;
      }
    }
  }

  if (status === "submitted") {
    if (!pkgResult.ok) {
      status = "rejected";
      reason = pkgResult.reason;
    } else {
      await db.run("INSERT INTO repro_packages (id, critique_id, spec_json, created_at) VALUES (?, ?, ?, ?)", [
        shortId(),
        id,
        JSON.stringify(pkgResult.pkg),
        ts,
      ]);
      const run = await input.runner.run(pkgResult.pkg);
      runJson = run;
      const settled = settleRun(run, input.kind === "counter" ? "counter" : "critique");
      status = settled.status;
      reason = settled.reason;
      rerun = settled.rerun;
    }
  }

  await db.run(
    `UPDATE critiques SET status = ?, rejection_reason = ?, rerun_passed = ?, prescreen_json = ?, run_json = ?, updated_at = ? WHERE id = ?`,
    [status, reason, rerun, JSON.stringify(prescreen), JSON.stringify(runJson), ts, id],
  );
  await db.run("UPDATE papers SET updated_at = ? WHERE id = ?", [ts, input.paper.id]);
  await logActivity(db, {
    paperId: input.paper.id,
    critiqueId: id,
    actorId: input.user.id,
    kind: "critique_submitted",
    en: `${input.kind === "counter" ? "Counter-critique" : "Critique"} filed on ${input.paper.title} (${status}).`,
    es: `${input.kind === "counter" ? "Contracrítica" : "Crítica"} presentada sobre ${input.paper.title} (${status}).`,
    now: input.now,
  });
  if (input.agentName && input.agentModel) {
    await db.run("INSERT INTO agent_registrations (id, user_id, agent_name, model_name, created_at) VALUES (?, ?, ?, ?, ?)", [
      shortId(),
      input.user.id,
      input.agentName.slice(0, 120),
      input.agentModel.slice(0, 120),
      ts,
    ]);
  }
  if (input.kind === "counter" && input.parent && status === "rejected") {
    await refreshRedTeam(db, input.parent.id, input.now);
  }
  const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [id]);
  return { ok: true, critique: critique! };
}

async function submitReply(db: Db, input: SubmitInput): Promise<Fail | Ok<{ critique: CritiqueRow }>> {
  const authors = JSON.parse(input.paper.authors_json) as { orcid?: string | null }[];
  const orcid = (input.user.orcid ?? "").replace(/^https?:\/\/orcid\.org\//, "");
  const matched = Boolean(orcid) && authors.some((a) => (a.orcid ?? "").replace(/^https?:\/\/orcid\.org\//, "") === orcid);
  if (!matched && !input.user.is_demo) return fail("not_author", 403);
  if (input.plain.trim().length < 20) return fail("text_too_short");
  const links = cleanLinks(input.evidence);
  if (links.length === 0) return fail("evidence_required");
  const ts = input.now.toISOString();
  const id = shortId();
  await db.run(
    `INSERT INTO critiques (
      id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
      evidence_level, status, locale, coi_declaration, prescreen_json, agent_name, agent_model,
      idempotency_key, created_at, updated_at
    ) VALUES (?, ?, ?, 'author_reply', ?, 'other', ?, ?, 'conjecture', 'published', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.paper.id,
      input.user.id,
      input.targetedClaim.trim() || input.paper.title,
      input.technical.trim() || input.plain.trim(),
      input.plain.trim(),
      input.locale,
      input.coi.trim() || "author reply",
      JSON.stringify({ author_match: matched, demonstration: !matched && Boolean(input.user.is_demo) }),
      input.agentName ?? null,
      input.agentModel ?? null,
      input.idempotencyKey ?? null,
      ts,
      ts,
    ],
  );
  for (const link of links) {
    await db.run("INSERT INTO evidence_links (id, critique_id, url, label, kind) VALUES (?, ?, ?, ?, ?)", [
      shortId(),
      id,
      link.url,
      link.label,
      link.kind,
    ]);
  }
  await db.run("UPDATE papers SET updated_at = ? WHERE id = ?", [ts, input.paper.id]);
  await logActivity(db, {
    paperId: input.paper.id,
    critiqueId: id,
    actorId: input.user.id,
    kind: "author_reply",
    en: matched ? `Author reply posted on ${input.paper.title}.` : `Demonstration reply posted on ${input.paper.title}. Not the paper's authors.`,
    es: matched ? `Respuesta de autoría en ${input.paper.title}.` : `Respuesta de demostración en ${input.paper.title}. No es de los autores.`,
    now: input.now,
  });
  const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [id]);
  return { ok: true, critique: critique! };
}

function cleanLinks(evidence: EvidenceInput[]): EvidenceInput[] {
  const out: EvidenceInput[] = [];
  for (const link of evidence) {
    const url = safeHttpUrl(link.url || "");
    if (!url) continue;
    const kind = ["data", "code", "notebook", "calculation", "other"].includes(link.kind) ? link.kind : "other";
    out.push({ url, label: (link.label || kind).slice(0, 160), kind });
  }
  return out;
}

async function holdsLease(db: Db, userId: string, paperId: string, claimId: string | null, now: Date): Promise<boolean> {
  const row = await db.get<{ id: string }>(
    `SELECT id FROM leases WHERE paper_id = ? AND user_id = ? AND released_at IS NULL AND expires_at > ?
     AND ((? IS NULL AND claim_id IS NULL) OR claim_id = ?)`,
    [paperId, userId, now.toISOString(), claimId, claimId],
  );
  return Boolean(row);
}

export async function claimLease(
  db: Db,
  input: { user: UserRow; paperId: string; claimId?: string | null; agentName: string; now: Date; hours?: number },
): Promise<Fail | Ok<{ leaseId: string; expiresAt: string }>> {
  const paper = await db.get("SELECT id FROM papers WHERE id = ?", [input.paperId]);
  if (!paper) return fail("not_found", 404);
  const claimId = input.claimId ?? null;
  const nowIso = input.now.toISOString();
  const held = await db.get<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM leases WHERE paper_id = ? AND released_at IS NULL AND expires_at > ?
     AND ((? IS NULL AND claim_id IS NULL) OR claim_id = ?) AND user_id != ?`,
    [input.paperId, nowIso, claimId, claimId, input.user.id],
  );
  if (held) return fail("lease_held", 409);
  const expires = new Date(input.now.getTime() + (input.hours ?? 2) * 3600 * 1000).toISOString();
  const mine = await db.get<{ id: string }>(
    `SELECT id FROM leases WHERE paper_id = ? AND user_id = ? AND released_at IS NULL AND expires_at > ?
     AND ((? IS NULL AND claim_id IS NULL) OR claim_id = ?)`,
    [input.paperId, input.user.id, nowIso, claimId, claimId],
  );
  if (mine) {
    await db.run("UPDATE leases SET expires_at = ?, agent_name = ? WHERE id = ?", [expires, input.agentName.slice(0, 120), mine.id]);
    return { ok: true, leaseId: mine.id, expiresAt: expires };
  }
  const id = shortId();
  await db.run(
    "INSERT INTO leases (id, paper_id, claim_id, user_id, agent_name, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, input.paperId, claimId, input.user.id, input.agentName.slice(0, 120), expires, nowIso],
  );
  return { ok: true, leaseId: id, expiresAt: expires };
}

const HUMAN_FROM: Record<string, string[]> = {
  awaiting_red_team: ["under_review", "verified", "rejected"],
  red_team_passed: ["under_review", "verified", "rejected"],
  under_review: ["verified", "disputed", "rejected"],
  disputed: ["under_review"],
  rejected: ["under_review"],
  verified: ["disputed"],
};

export async function reviewCritique(
  db: Db,
  input: { reviewer: UserRow; critique: CritiqueRow; decision: "under_review" | "verified" | "disputed" | "rejected"; notes: string; now: Date },
): Promise<Fail | Ok<{ critique: CritiqueRow }>> {
  if (input.critique.kind === "author_reply") return fail("illegal_transition");
  if (!input.notes.trim()) return fail("text_too_short");
  const allowed = HUMAN_FROM[input.critique.status] ?? [];
  if (!allowed.includes(input.decision)) return fail("illegal_transition");
  if (input.decision === "verified" && input.critique.evidence_level === "demonstrated" && !canMarkDemonstrated(Boolean(input.critique.rerun_passed), input.critique.discovery)) {
    return fail("rerun_required");
  }
  if (input.decision === "verified" && !input.critique.rerun_passed && input.critique.discovery !== "historical_record") {
    return fail("illegal_transition");
  }
  const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [input.critique.author_id]);
  if (!author) return fail("not_found", 404);
  const parent = input.critique.parent_id
    ? await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [input.critique.parent_id])
    : undefined;
  const conflict = reviewConflict({
    reviewerId: input.reviewer.id,
    authorId: author.id,
    parentAuthorId: parent?.author_id,
    reviewerAffiliation: input.reviewer.affiliation,
    authorAffiliation: author.affiliation,
    reviewerCollaborators: input.reviewer.collaborator_handles,
    authorCollaborators: author.collaborator_handles,
    reviewerHandle: input.reviewer.handle,
    authorHandle: author.handle,
  });
  if (conflict) return fail(conflict, 403);
  const eligible =
    input.reviewer.role === "reviewer" ||
    input.reviewer.role === "admin" ||
    (input.reviewer.reputation >= REVIEWER_REPUTATION_BAR && (input.reviewer.orcid || input.reviewer.is_demo));
  if (!eligible) return fail("reviewer_ineligible", 403);

  if (input.decision === "verified" && input.critique.parent_id == null) {
    const openCounter = await db.get<{ id: string }>(
      `SELECT id FROM critiques WHERE parent_id = ? AND rerun_passed = 1 AND status IN ('under_review', 'awaiting_red_team', 'red_team_passed', 'submitted')`,
      [input.critique.id],
    );
    if (openCounter) return fail("counter_pending", 409);
  }

  const ts = input.now.toISOString();
  const evidence = (isEvidenceLevel(input.critique.evidence_level) ? input.critique.evidence_level : "conjecture") as EvidenceLevel;
  let reviewPoints = 0;
  if (input.decision === "verified" || input.decision === "rejected" || input.decision === "disputed") {
    reviewPoints = reviewerHoldPoints(input.decision, evidence);
    await creditUser(db, input.reviewer, reviewPoints, "review_holds", input.critique.id, { decision: input.decision, evidence }, input.now);
  }
  await db.run(
    "INSERT INTO reviews (id, critique_id, reviewer_id, decision, notes, points, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [shortId(), input.critique.id, input.reviewer.id, input.decision, input.notes.trim(), reviewPoints, ts],
  );
  await db.run("UPDATE critiques SET status = ?, updated_at = ? WHERE id = ?", [input.decision, ts, input.critique.id]);

  if (input.decision === "verified") {
    await awardVerified(db, input.critique.id, input.now);
    if (parent) await overturnParent(db, parent, input.now);
  }
  if (input.decision === "rejected" || input.decision === "disputed") {
    const freshAuthor = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [author.id]);
    if (freshAuthor) await setBrier(db, { ...input.critique, brier_outcome: input.critique.brier_outcome }, freshAuthor, 0, input.now);
  }
  if (parent && (input.decision === "rejected" || input.decision === "disputed")) {
    await refreshRedTeam(db, parent.id, input.now);
  }
  await db.run("UPDATE papers SET updated_at = ? WHERE id = ?", [ts, input.critique.paper_id]);
  const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [input.critique.paper_id]);
  await logActivity(db, {
    paperId: input.critique.paper_id,
    critiqueId: input.critique.id,
    actorId: input.reviewer.id,
    kind: "review",
    en: `Review marked a critique ${input.decision} on ${paper?.title ?? "a paper"}.`,
    es: `Una revisión marcó una crítica como ${input.decision} en ${paper?.title ?? "un paper"}.`,
    now: input.now,
  });
  const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [input.critique.id]);
  return { ok: true, critique: critique! };
}

async function creditUser(
  db: Db,
  user: UserRow,
  points: number,
  reason: string,
  critiqueId: string | null,
  formula: unknown,
  now: Date,
) {
  if (points === 0) return;
  const ts = now.toISOString();
  const linked = Boolean(user.orcid) || Boolean(user.is_demo);
  if (linked && points > 0) {
    await db.run("UPDATE users SET reputation = reputation + ?, last_earned_at = ?, updated_at = ? WHERE id = ?", [
      points,
      ts,
      ts,
      user.id,
    ]);
  } else if (linked && points < 0) {
    await db.run("UPDATE users SET reputation = reputation + ?, updated_at = ? WHERE id = ?", [points, ts, user.id]);
  } else {
    await db.run("UPDATE users SET provisional_reputation = provisional_reputation + ?, updated_at = ? WHERE id = ?", [
      points,
      ts,
      user.id,
    ]);
    reason = points > 0 ? "provisional_orcid" : reason;
  }
  await db.run(
    "INSERT INTO reputation_events (id, user_id, critique_id, points, reason, formula_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [shortId(), user.id, critiqueId, points, reason, JSON.stringify(formula), ts],
  );
}

async function setBrier(db: Db, critique: CritiqueRow, user: UserRow, outcome: 0 | 1, now: Date) {
  if (critique.confidence === null || critique.confidence === undefined) return;
  const next = brierScore(critique.confidence, outcome);
  let sum = user.brier_sum;
  let n = user.brier_n;
  if (critique.brier_outcome === null || critique.brier_outcome === undefined) {
    sum += next;
    n += 1;
  } else if (Number(critique.brier_outcome) !== outcome) {
    const prev = brierScore(critique.confidence, Number(critique.brier_outcome) as 0 | 1);
    sum = sum - prev + next;
  } else {
    return;
  }
  await db.run("UPDATE users SET brier_sum = ?, brier_n = ?, updated_at = ? WHERE id = ?", [sum, n, now.toISOString(), user.id]);
  await db.run("UPDATE critiques SET brier_outcome = ? WHERE id = ?", [outcome, critique.id]);
  user.brier_sum = sum;
  user.brier_n = n;
}

async function awardVerified(db: Db, critiqueId: string, now: Date) {
  const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [critiqueId]);
  if (!critique || critique.discovery !== "original" || critique.points_awarded > 0) {
    if (critique) {
      const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [critique.author_id]);
      if (author) await setBrier(db, critique, author, 1, now);
      await awardBadges(db, critique.author_id, now);
    }
    return;
  }
  const paper = await db.get<PaperRow>("SELECT * FROM papers WHERE id = ?", [critique.paper_id]);
  if (!paper) return;
  const earlier = await db.get<{ id: string }>(
    `SELECT id FROM critiques WHERE paper_id = ? AND flaw_type = ? AND status = 'verified' AND id != ? AND kind != 'author_reply'`,
    [paper.id, critique.flaw_type, critique.id],
  );
  const evidence = (isEvidenceLevel(critique.evidence_level) ? critique.evidence_level : "conjecture") as EvidenceLevel;
  const scoreInput = { evidence, citations: paper.citation_count, firstToDocument: !earlier };
  const rawPoints = critiquePoints(scoreInput);
  const priorSameFlaw = await db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM critiques WHERE author_id = ? AND flaw_type = ? AND status = 'verified' AND id != ?`,
    [critique.author_id, critique.flaw_type, critique.id],
  );
  const priorN = Number(priorSameFlaw?.n ?? 0);
  const points = rawPoints > 0 ? Math.max(1, Math.round(rawPoints / (1 + 0.5 * priorN))) : 0;
  const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [critique.author_id]);
  if (!author) return;
  await creditUser(db, author, points, "verified_critique", critique.id, formulaRecord(scoreInput, points), now);
  await db.run("UPDATE critiques SET points_awarded = ? WHERE id = ?", [points, critique.id]);
  const refreshed = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [author.id]);
  await setBrier(db, critique, refreshed ?? author, 1, now);
  await awardBadges(db, author.id, now);
}

async function overturnParent(db: Db, parent: CritiqueRow, now: Date) {
  const ts = now.toISOString();
  if (parent.points_awarded > 0) {
    const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [parent.author_id]);
    if (author) {
      const penalty = overturnPenalty(parent.points_awarded);
      await creditUser(db, author, penalty, "overturned", parent.id, { clawback: parent.points_awarded }, now);
      await setBrier(db, parent, author, 0, now);
    }
  } else {
    const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [parent.author_id]);
    if (author) await setBrier(db, parent, author, 0, now);
  }
  const verifyReview = await db.get<{ reviewer_id: string; points: number }>(
    "SELECT reviewer_id, points FROM reviews WHERE critique_id = ? AND decision = 'verified' ORDER BY created_at DESC LIMIT 1",
    [parent.id],
  );
  if (verifyReview && verifyReview.points > 0) {
    const reviewer = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [verifyReview.reviewer_id]);
    if (reviewer) {
      await creditUser(db, reviewer, overturnPenalty(verifyReview.points), "review_overturned", parent.id, { clawback: verifyReview.points }, now);
    }
  }
  await db.run("UPDATE critiques SET status = 'disputed', points_awarded = 0, updated_at = ? WHERE id = ?", [ts, parent.id]);
}

async function refreshRedTeam(db: Db, parentId: string, now: Date) {
  const parent = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [parentId]);
  if (!parent) return;
  if (parent.status === "disputed" || parent.status === "rejected" || parent.status === "misstated" || parent.status === "non_original") return;
  const counters = await db.all<CritiqueRow>("SELECT * FROM critiques WHERE parent_id = ?", [parentId]);
  if (counters.length === 0) return;
  const open = counters.some((c) => !["rejected", "misstated", "non_original", "disputed"].includes(c.status) && c.kind === "counter");
  if (open) return;
  await db.run("UPDATE critiques SET red_team_cleared = 1, status = CASE WHEN status = 'verified' THEN status ELSE 'red_team_passed' END, updated_at = ? WHERE id = ?", [
    now.toISOString(),
    parentId,
  ]);
  const independent = counters.filter((c) => c.kind === "counter" && c.author_id !== parent.author_id && c.run_json && c.run_json !== "{}");
  const identified: CritiqueRow[] = [];
  for (const counter of independent) {
    const attacker = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [counter.author_id]);
    if (attacker && (attacker.orcid || attacker.github) && attacker.is_demo === 0) identified.push(counter);
  }
  const failedAttacks = identified.filter((c) => ["rejected", "misstated", "non_original"].includes(c.status)).length;
  await db.run("UPDATE papers SET attacks_survived = ? WHERE id = ?", [failedAttacks, parent.paper_id]);
  const paid = await db.get<{ id: string }>("SELECT id FROM reputation_events WHERE critique_id = ? AND reason = 'survived_attack'", [parentId]);
  if (!paid && parent.discovery === "original") {
    const author = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [parent.author_id]);
    const evidence = (isEvidenceLevel(parent.evidence_level) ? parent.evidence_level : "conjecture") as EvidenceLevel;
    const bonus = survivalBonus(failedAttacks, evidence);
    if (author && bonus > 0) {
      await creditUser(db, author, bonus, "survived_attack", parentId, { attacks: failedAttacks, evidence }, now);
      await db.run("UPDATE critiques SET points_awarded = points_awarded + ? WHERE id = ?", [bonus, parentId]);
    }
  }
  if (failedAttacks > 0) await grantBadge(db, parent.author_id, `survived:${Math.min(failedAttacks, 5)}`, parentId, now);
  const paper = await db.get<PaperRow>("SELECT title FROM papers WHERE id = ?", [parent.paper_id]);
  const locale = parent.locale === "es" ? "es" : "en";
  await queueShareDraft(db, {
    userId: parent.author_id,
    critiqueId: parentId,
    kind: "survived",
    locale,
    body: draftBody(locale, "survived", paper?.title ?? "a paper", `/c/${parentId}`),
    now,
  });
  await awardBadges(db, parent.author_id, now);
}

function fieldSlug(field: string): string {
  return field.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "general";
}

async function grantBadge(db: Db, userId: string, badge: string, critiqueId: string | null, now: Date) {
  const existing = await db.get("SELECT id FROM badges WHERE user_id = ? AND badge = ?", [userId, badge]);
  if (existing) return;
  await db.run("INSERT INTO badges (id, user_id, badge, critique_id, awarded_at) VALUES (?, ?, ?, ?, ?)", [
    shortId(),
    userId,
    badge,
    critiqueId,
    now.toISOString(),
  ]);
}

export async function awardBadges(db: Db, userId: string, now: Date) {
  const rows = await db.all<CritiqueRow & { citation_count: number; field: string }>(
    `SELECT c.*, p.citation_count AS citation_count, p.field AS field
     FROM critiques c JOIN papers p ON p.id = c.paper_id
     WHERE c.author_id = ? AND c.status = 'verified' AND c.kind != 'author_reply'`,
    [userId],
  );
  const original = rows.filter((r) => r.discovery === "original");
  if (original.length >= 1) await grantBadge(db, userId, "first_verified", original[0].id, now);
  if (rows.some((r) => r.discovery === "historical_record")) {
    await grantBadge(db, userId, "sourced_record", rows.find((r) => r.discovery === "historical_record")!.id, now);
  }
  for (const row of original) {
    if (row.evidence_level === "demonstrated" && row.rerun_passed) {
      const code = await db.get("SELECT id FROM evidence_links WHERE critique_id = ? AND kind IN ('code', 'notebook')", [row.id]);
      if (code) await grantBadge(db, userId, "reproduced_with_code", row.id, now);
    }
    if (row.citation_count >= FAMOUS_CITATION_BAR) await grantBadge(db, userId, "overturned_famous", row.id, now);
    if (row.red_team_cleared) await grantBadge(db, userId, "survived_counter", row.id, now);
  }
  const locales = new Set(original.map((r) => r.locale));
  if (locales.has("en") && locales.has("es")) await grantBadge(db, userId, "multilingual", null, now);
  const counts = new Map<string, { n: number; id: string }>();
  for (const row of original) {
    const key = row.field || "Unspecified";
    const cur = counts.get(key) ?? { n: 0, id: row.id };
    cur.n += 1;
    counts.set(key, cur);
  }
  for (const [field, info] of counts) {
    if (info.n >= FIELD_SPECIALIST_BAR) await grantBadge(db, userId, `field:${fieldSlug(field)}`, info.id, now);
  }
}

export async function linkOrcid(db: Db, user: UserRow, orcid: string, displayName: string | null, now: Date): Promise<Fail | Ok<{ user: UserRow }>> {
  const clean = orcid.replace(/^https?:\/\/orcid\.org\//, "");
  const other = await db.get<{ id: string }>("SELECT id FROM users WHERE orcid = ? AND id != ?", [clean, user.id]);
  if (other) return fail("orcid_taken", 409);
  const ts = now.toISOString();
  await db.run("UPDATE users SET orcid = ?, display_name = COALESCE(?, display_name), updated_at = ? WHERE id = ?", [
    clean,
    displayName,
    ts,
    user.id,
  ]);
  if (user.provisional_reputation > 0) {
    await db.run(
      "UPDATE users SET reputation = reputation + ?, provisional_reputation = 0, last_earned_at = ?, updated_at = ? WHERE id = ?",
      [user.provisional_reputation, ts, ts, user.id],
    );
    await db.run(
      "INSERT INTO reputation_events (id, user_id, points, reason, formula_json, created_at) VALUES (?, ?, ?, 'orcid_unlocked', '{}', ?)",
      [shortId(), user.id, user.provisional_reputation, ts],
    );
  }
  const fresh = await db.get<UserRow>("SELECT * FROM users WHERE id = ?", [user.id]);
  return { ok: true, user: fresh! };
}

export function journalCommentMarkdown(input: {
  brand: string;
  paper: PaperRow;
  critique: CritiqueRow;
  links: { url: string; label: string }[];
  handle: string;
}): string {
  const authors = (JSON.parse(input.paper.authors_json) as { name: string }[]).map((a) => a.name).join(", ");
  return [
    `# Comment on ${input.paper.title}`,
    "",
    `This draft was exported from ${input.brand} for a journal correspondence. It is not itself a publication.`,
    "",
    `**Paper.** ${authors}. ${input.paper.title}. ${input.paper.venue} ${input.paper.year ?? ""}. ${input.paper.doi ? `https://doi.org/${input.paper.doi}` : ""}`.trim(),
    "",
    `**Targeted claim.** ${input.critique.targeted_claim}`,
    "",
    `**Flaw type.** ${input.critique.flaw_type}`,
    "",
    `**Plain-language summary.** ${input.critique.plain_summary}`,
    "",
    input.critique.technical_explanation,
    "",
    `**Published result.** ${input.critique.original_result}`,
    "",
    `**Corrected result.** ${input.critique.corrected_result}`,
    "",
    `**Evidence level.** ${input.critique.evidence_level}. **Status.** ${input.critique.status}.`,
    "",
    "**Links.**",
    ...input.links.map((l) => `- ${l.label}: ${l.url}`),
    "",
    `Contributor: @${input.handle}. Agent: ${input.critique.agent_name ?? "human"} ${input.critique.agent_model ?? ""}.`.trim(),
    "",
  ].join("\n");
}

export async function queueZenodo(db: Db, critique: CritiqueRow, now: Date): Promise<Fail | Ok<{ status: string }>> {
  if (critique.status !== "verified") return fail("zenodo_not_verified");
  const existing = await db.get<{ status: string }>("SELECT status FROM zenodo_records WHERE critique_id = ?", [critique.id]);
  if (existing) return { ok: true, status: existing.status };
  await db.run(
    "INSERT INTO zenodo_records (id, critique_id, status, note, created_at) VALUES (?, ?, 'queued_not_configured', ?, ?)",
    [
      shortId(),
      critique.id,
      "Zenodo minting is a placeholder. Set a Zenodo token and deposit endpoint before a DOI is issued. No DOI was created.",
      now.toISOString(),
    ],
  );
  return { ok: true, status: "queued_not_configured" };
}

export async function saveCommentDraft(db: Db, markdown: string, critiqueId: string, now: Date): Promise<string> {
  const id = shortId();
  await db.run("INSERT INTO comment_drafts (id, critique_id, body_md, created_at) VALUES (?, ?, ?, ?)", [
    id,
    critiqueId,
    markdown,
    now.toISOString(),
  ]);
  return id;
}

export function calibrationOf(user: Pick<UserRow, "brier_sum" | "brier_n">): number | null {
  if (user.brier_n < CALIBRATION_MIN_N) return null;
  return Math.round((1 - user.brier_sum / user.brier_n) * 1000) / 1000;
}

export const scoringPublic = {
  BASE_POINTS,
  EVIDENCE_WEIGHT,
  CALIBRATION_MIN_N,
  FAMOUS_CITATION_BAR,
  FIELD_SPECIALIST_BAR,
  REVIEWER_REPUTATION_BAR,
};

export async function refreshTrackedPaper(
  db: Db,
  paper: PaperRow,
  clients: {
    openalex: OpenAlexClient;
    crossref: { updates(doi: string): Promise<{ retractions: { type: string; doi: string | null; label: string }[]; corrections: { type: string; doi: string | null; label: string }[] }> };
  },
  now: Date,
): Promise<void> {
  if (!paper.openalex_id) return;
  let work: OpenAlexWork | null = null;
  try {
    work = await clients.openalex.getById(paper.openalex_id);
  } catch {
    work = null;
  }
  const ts = now.toISOString();
  if (work) {
    const velocity = citationVelocity(work.countsByYear, now.getUTCFullYear());
    const citationsChanged = work.citationCount !== paper.citation_count;
    await db.run(
      `UPDATE papers SET citation_count = ?, counts_by_year_json = ?, citation_velocity = ?, abstract = ?,
       venue = ?, year = ?, field = ?, field_id = ?, is_retracted = ?, landing_url = ?, updated_at = ? WHERE id = ?`,
      [
        work.citationCount,
        JSON.stringify(work.countsByYear),
        velocity,
        work.abstract || paper.abstract,
        work.venue || paper.venue,
        work.year,
        work.field || paper.field,
        work.fieldId || paper.field_id,
        work.retracted ? 1 : paper.is_retracted,
        work.landingUrl || paper.landing_url,
        ts,
        paper.id,
      ],
    );
    if (work.retracted && !paper.is_retracted) {
      const added = await addFlag(db, paper.id, "retraction", "OpenAlex marks this work retracted.", work.landingUrl || "", now);
      if (added) {
        await logActivity(db, {
          paperId: paper.id,
          kind: "retraction",
          en: `OpenAlex now marks “${paper.title}” as retracted.`,
          es: `OpenAlex marca «${paper.title}» como retractado.`,
          now,
        });
      }
    }
    if (citationsChanged) {
      await logActivity(db, {
        paperId: paper.id,
        kind: "citations",
        en: `Citation count for “${paper.title}” is now ${work.citationCount}.`,
        es: `Las citas de «${paper.title}» ahora son ${work.citationCount}.`,
        now,
      });
    }
  }
  if (paper.doi) {
    try {
      const updates = await clients.crossref.updates(paper.doi);
      for (const notice of updates.retractions) {
        const added = await addFlag(db, paper.id, "retraction", notice.label || notice.type, notice.doi ? `https://doi.org/${notice.doi}` : "", now);
        if (added) {
          await db.run("UPDATE papers SET is_retracted = 1, updated_at = ? WHERE id = ?", [ts, paper.id]);
          await logActivity(db, {
            paperId: paper.id,
            kind: "retraction",
            en: `Crossref lists a retraction related to “${paper.title}”.`,
            es: `Crossref registra una retractación ligada a «${paper.title}».`,
            now,
          });
        }
      }
      for (const notice of updates.corrections) {
        const added = await addFlag(db, paper.id, "correction", notice.label || notice.type, notice.doi ? `https://doi.org/${notice.doi}` : "", now);
        if (added) {
          await logActivity(db, {
            paperId: paper.id,
            kind: "correction",
            en: `Crossref lists a correction related to “${paper.title}”.`,
            es: `Crossref registra una corrección ligada a «${paper.title}».`,
            now,
          });
        }
      }
    } catch {
      /* leave the previous flags in place */
    }
  }
  if (paper.openalex_id) {
    const prior: PriorArt[] = [];
    for (const keyword of ["replication", "comment", "corrigendum", "reanalysis"]) {
      try {
        prior.push(...(await clients.openalex.citing(paper.openalex_id, keyword)));
      } catch {
        /* skip this keyword */
      }
    }
    const seen = new Set<string>(JSON.parse(paper.seen_citing_json || "[]") as string[]);
    const matching = prior.filter((p) => p.openalexId && PRIOR_RE.test(p.title));
    if (!paper.metadata_refreshed_at) {
      for (const item of matching) seen.add(item.openalexId);
    } else {
      for (const item of matching) {
        if (seen.has(item.openalexId)) continue;
        seen.add(item.openalexId);
        const added = await addFlag(
          db,
          paper.id,
          "new_replication",
          item.title,
          item.doi ? `https://doi.org/${item.doi}` : item.url,
          now,
        );
        if (added) {
          await logActivity(db, {
            paperId: paper.id,
            kind: "new_replication",
            en: `New citing work that looks like a comment or replication: ${item.title}`,
            es: `Nuevo trabajo que cita y parece comentario o replicación: ${item.title}`,
            now,
          });
        }
      }
    }
    await db.run("UPDATE papers SET seen_citing_json = ?, metadata_refreshed_at = ?, updated_at = ? WHERE id = ?", [
      JSON.stringify([...seen]),
      ts,
      ts,
      paper.id,
    ]);
  }
}

export async function replaceTrending(db: Db, openalex: OpenAlexClient, fields: { id: string; name: string }[], now: Date) {
  const rows: {
    openalexId: string;
    doi: string | null;
    title: string;
    year: number | null;
    venue: string;
    citationCount: number;
    velocity: number;
    reason: string;
    field: string;
    landing: string;
  }[] = [];
  for (const field of fields) {
    try {
      for (const work of await openalex.trending(field.id)) {
        rows.push({
          openalexId: work.openalexId,
          doi: work.doi,
          title: work.title,
          year: work.year,
          venue: work.venue,
          citationCount: work.citationCount,
          velocity: citationVelocity(work.countsByYear, now.getUTCFullYear()),
          reason: "citation_velocity",
          field: field.name,
          landing: work.landingUrl,
        });
      }
    } catch {
      /* field skipped */
    }
    try {
      for (const work of await openalex.retracted(field.id)) {
        rows.push({
          openalexId: work.openalexId,
          doi: work.doi,
          title: work.title,
          year: work.year,
          venue: work.venue,
          citationCount: work.citationCount,
          velocity: 0,
          reason: "retracted",
          field: field.name,
          landing: work.landingUrl,
        });
      }
    } catch {
      /* field skipped */
    }
  }
  if (rows.length === 0) return;
  await db.run("DELETE FROM trending");
  const ts = now.toISOString();
  for (const row of rows) {
    await db.run(
      `INSERT INTO trending (id, openalex_id, doi, title, year, venue, citation_count, velocity, reason, field, landing_url, refreshed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [shortId(), row.openalexId, row.doi, row.title, row.year, row.venue, row.citationCount, row.velocity, row.reason, row.field, row.landing, ts],
    );
  }
}

export async function applyReputationDecay(db: Db, now: Date) {
  const users = await db.all<UserRow>("SELECT * FROM users WHERE reputation > 0");
  for (const user of users) {
    const days = daysBetween(now, user.last_earned_at ?? user.created_at);
    const next = decayedReputation(user.reputation, days);
    const delta = round1(next - user.reputation);
    if (delta < 0) await creditUser(db, user, delta, "decay", null, { daysInactive: days, rate: "2% per 30 days after 90" }, now);
  }
}

export async function releaseExpiredLeases(db: Db, now: Date) {
  await db.run("UPDATE leases SET released_at = ? WHERE released_at IS NULL AND expires_at <= ?", [now.toISOString(), now.toISOString()]);
}

/**
 * Autonomous Popperian promotion:
 * Any sandbox-reproduced critique that survives the challenge window (default 72h)
 * with zero active counter-critiques promotes automatically and scores on the board.
 * It remains permanently open to future counter-critiques with full point clawback.
 */
export async function autoPromoteExpiredRedTeam(
  db: Db,
  now: Date,
  windowHours = 336,
): Promise<string[]> {
  const cutoff = new Date(now.getTime() - windowHours * 3600 * 1000).toISOString();
  const candidates = await db.all<CritiqueRow>(
    `SELECT * FROM critiques
     WHERE status = 'awaiting_red_team'
       AND rerun_passed = 1
       AND kind = 'critique'
       AND discovery = 'original'
       AND updated_at <= ?`,
    [cutoff],
  );
  const promoted: string[] = [];
  for (const c of candidates) {
    const activeCounter = await db.get<{ id: string }>(
      `SELECT id FROM critiques
       WHERE parent_id = ? AND kind = 'counter'
         AND status IN ('submitted', 'pending_sandbox', 'awaiting_runner', 'awaiting_red_team', 'red_team_passed', 'under_review', 'verified')
       LIMIT 1`,
      [c.id],
    );
    if (activeCounter) continue;
    // Popperian rule: silence NEVER corroborates. Require at least 1 real counter-critique attempt that failed.
    const survivedCounter = await db.get<{ id: string }>(
      `SELECT id FROM critiques
       WHERE parent_id = ? AND kind = 'counter'
         AND status IN ('rejected', 'disputed', 'misstated', 'non_original')
       LIMIT 1`,
      [c.id],
    );
    if (!survivedCounter) continue;
    await db.run(
      `UPDATE critiques SET status = 'verified', updated_at = ? WHERE id = ? AND status = 'awaiting_red_team'`,
      [now.toISOString(), c.id],
    );
    await awardVerified(db, c.id, now);
    await logActivity(db, {
      paperId: c.paper_id,
      critiqueId: c.id,
      actorId: c.author_id,
      kind: "critique_corroborated_14d",
      en: `Corroborated after surviving a code challenge and completing the ${Math.round(windowHours / 24)}-day author window.`,
      es: `Corroborado tras sobrevivir una contra-réplica con código y completar la ventana de ${Math.round(windowHours / 24)} días para autores.`,
      now,
    });
    promoted.push(c.id);
  }
  return promoted;
}

export async function runDaily(
  db: Db,
  clients: {
    openalex: OpenAlexClient;
    crossref: { updates(doi: string): Promise<{ retractions: { type: string; doi: string | null; label: string }[]; corrections: { type: string; doi: string | null; label: string }[] }> };
  },
  fields: { id: string; name: string }[],
  now: Date,
) {
  const papers = await db.all<PaperRow>("SELECT * FROM papers WHERE is_fixture = 0");
  for (const paper of papers) {
    await refreshTrackedPaper(db, paper, clients, now);
  }
  await replaceTrending(db, clients.openalex, fields, now);
  if (clients.openalex.corpus) {
    try {
      const works = await clients.openalex.corpus(20);
      for (const work of works) {
        await createPaper(db, { user: null, work, claims: [], now });
      }
    } catch {
      /* corpus pull is best-effort */
    }
  }
  await autoPromoteExpiredRedTeam(db, now, 336);
  await applyReputationDecay(db, now);
  await releaseExpiredLeases(db, now);
}

export type { ReproPackage };
