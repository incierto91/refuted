import type { Db } from "../db/index";
import type { Locale } from "../brand";
import { advanceDiscovery, discoveryFingerprint, parseFalsifiableClaims, type DiscoveryStage, type FalsifiableClaim } from "../lib/discovery";
import { classifyNovelty, mergeLogs, runPriorArtSearch, type PriorArtLog } from "../lib/priorart";
import type { OpenAlexClient } from "../lib/openalex";
import type { ReproPackage, ReproRunner } from "../lib/repro";
import { safeHttpUrl, shortId } from "../lib/text";
import { statementFidelity } from "../lib/fidelity";
import type { UserRow } from "./domain";

const PRIOR_ART_POINTS = 12;
const NOVELTY_COST = 6;

export type DiscoveryRow = {
  id: string;
  author_id: string;
  title: string;
  summary: string;
  field: string;
  claims_json: string;
  package_json: string;
  fingerprint: string;
  stage: string;
  priority_at: string;
  attacks_survived: number;
  points_awarded: number;
  run_json: string;
  locale: string;
  agent_name: string | null;
  agent_model: string | null;
  novelty: string;
  prior_art_log: string;
  original_credit: string;
  prior_url: string;
  created_at: string;
  updated_at: string;
};

function asPackage(script: string, data: { filename: string; content: string }[], claims: FalsifiableClaim[]): ReproPackage {
  return {
    kind: "script",
    runtime: "python3",
    image: "python:3.12-slim",
    script,
    data,
    claims: {
      original: { name: "unused", value: 0, tolerance: 1 },
      corrected: { name: "unused", value: 1, tolerance: 1 },
    },
    mode: "discovery",
    discoveryClaims: claims,
  };
}

async function addPoints(db: Db, userId: string, critiqueId: string | null, points: number, reason: string, now: Date) {
  if (!points) return;
  const ts = now.toISOString();
  await db.run("UPDATE users SET reputation = reputation + ?, last_earned_at = CASE WHEN ? > 0 THEN ? ELSE last_earned_at END, updated_at = ? WHERE id = ?", [
    points,
    points,
    ts,
    ts,
    userId,
  ]);
  await db.run(
    "INSERT INTO reputation_events (id, user_id, critique_id, points, reason, formula_json, created_at) VALUES (?, ?, ?, ?, ?, '{}', ?)",
    [shortId(), userId, critiqueId, points, reason, ts],
  );
}

export async function submitDiscovery(
  db: Db,
  input: {
    user: UserRow;
    title: string;
    summary: string;
    field: string;
    claims: unknown;
    script: string;
    data: { filename: string; content: string }[];
    agentLog: PriorArtLog | null;
    locale: Locale;
    agentName: string | null;
    agentModel: string | null;
    now: Date;
    mailto: string;
    openalex: OpenAlexClient;
    runner: ReproRunner;
    fetchImpl?: typeof fetch;
  },
): Promise<{ ok: true; row: DiscoveryRow } | { ok: false; code: string }> {
  if (!input.agentLog || !Array.isArray(input.agentLog.queries) || input.agentLog.queries.length === 0) {
    return { ok: false, code: "prior_art_log_required" };
  }
  const parsed = parseFalsifiableClaims(input.claims);
  if (!parsed.ok) return { ok: false, code: parsed.reason };
  if (input.summary.trim().length < 40 || input.title.trim().length < 8) return { ok: false, code: "text_too_short" };
  const fingerprint = await discoveryFingerprint(parsed.claims);
  const earlier = await db.get<{ id: string; priority_at: string }>(
    "SELECT id, priority_at FROM discoveries WHERE fingerprint = ? AND stage IN ('conjecture', 'reproduced', 'survived_attacks')",
    [fingerprint],
  );
  if (earlier) return { ok: false, code: "not_first" };
  const query = parsed.claims.map((claim) => claim.statement).join(" ");
  const serverLog = await runPriorArtSearch({
    query: query.slice(0, 240),
    mailto: input.mailto,
    openalex: input.openalex,
    fetchImpl: input.fetchImpl,
    now: input.now,
  });
  const log = mergeLogs(input.agentLog, serverLog);
  const novelty = classifyNovelty(parsed.claims, log);
  const pkg = asPackage(input.script, input.data, parsed.claims);
  const run = await input.runner.run(pkg);
  const heldForSandbox = Boolean(run.deferred && run.reason === "pending_sandbox");
  let stage: DiscoveryStage = "conjecture";
  if (!heldForSandbox) stage = advanceDiscovery(stage, run.ok ? "rerun_pass" : "rerun_fail");
  if (novelty.status === "not_new") stage = "rejected";
  const ts = input.now.toISOString();
  const id = shortId();
  const credit = novelty.match ? novelty.match.title : "";
  const priorUrl = novelty.match?.url || (novelty.match?.doi ? `https://doi.org/${novelty.match.doi}` : "");
  await db.run(
    `INSERT INTO discoveries (
      id, author_id, title, summary, field, claims_json, package_json, fingerprint, stage, priority_at,
      run_json, locale, agent_name, agent_model, novelty, prior_art_log, original_credit, prior_url, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.user.id,
      input.title.trim(),
      input.summary.trim(),
      input.field.trim(),
      JSON.stringify(parsed.claims),
      JSON.stringify(pkg),
      fingerprint,
      stage,
      ts,
      JSON.stringify(run),
      input.locale,
      input.agentName,
      input.agentModel,
      novelty.status === "not_new" ? "not_new" : novelty.status,
      JSON.stringify(log),
      credit,
      priorUrl,
      ts,
      ts,
    ],
  );
  const row = await db.get<DiscoveryRow>("SELECT * FROM discoveries WHERE id = ?", [id]);
  return { ok: true, row: row! };
}

export async function attackDiscovery(
  db: Db,
  input: {
    user: UserRow;
    discovery: DiscoveryRow;
    attackType: "refutation" | "prior_art";
    summary: string;
    script?: string;
    data?: { filename: string; content: string }[];
    claims?: unknown;
    citationUrl?: string;
    citationDoi?: string;
    matchingClaim?: string;
    originalAuthors?: string;
    source?: string;
    now: Date;
    runner: ReproRunner;
  },
): Promise<{ ok: true; discovery: DiscoveryRow } | { ok: false; code: string }> {
  if (input.user.id === input.discovery.author_id) return { ok: false, code: "own_work" };
  if (input.summary.trim().length < 20) return { ok: false, code: "text_too_short" };
  const ts = input.now.toISOString();
  if (input.attackType === "prior_art") {
    if (input.source === "google_scholar") return { ok: false, code: "google_scholar_not_evidence" };
    const url = input.citationUrl ? safeHttpUrl(input.citationUrl) : input.citationDoi ? `https://doi.org/${input.citationDoi}` : null;
    if (!url) return { ok: false, code: "evidence_required" };
    const claims = JSON.parse(input.discovery.claims_json) as FalsifiableClaim[];
    const corpus = `${input.matchingClaim ?? ""} ${input.summary}`;
    const matched = claims.some((claim) => statementFidelity(claim.statement, corpus).score >= 0.5 || statementFidelity(corpus, claim.statement).score >= 0.5);
    if (!matched) return { ok: false, code: "prior_art_not_a_match" };
    await db.run(
      "INSERT INTO discovery_attacks (id, discovery_id, author_id, summary, package_json, stage, attack_type, created_at) VALUES (?, ?, ?, ?, '{}', 'upheld', 'prior_art', ?)",
      [shortId(), input.discovery.id, input.user.id, input.summary.trim(), ts],
    );
    const loss = Math.max(NOVELTY_COST, input.discovery.points_awarded);
    await addPoints(db, input.discovery.author_id, null, -loss, "novelty_lost", input.now);
    await addPoints(db, input.user.id, null, PRIOR_ART_POINTS, "prior_art", input.now);
    await db.run(
      "UPDATE discoveries SET stage = 'refuted', novelty = 'not_new', points_awarded = 0, original_credit = ?, prior_url = ?, updated_at = ? WHERE id = ?",
      [input.originalAuthors?.trim() || "Original authors", url, ts, input.discovery.id],
    );
  } else {
    const parsed = parseFalsifiableClaims(input.claims);
    if (!parsed.ok) return { ok: false, code: parsed.reason };
    const pkg = asPackage(input.script ?? "", input.data ?? [], parsed.claims);
    const run = await input.runner.run(pkg);
    const heldForSandbox = Boolean(run.deferred && run.reason === "pending_sandbox");
    const attackStage = heldForSandbox ? "pending_sandbox" : run.ok ? "reproduced" : "rejected";
    await db.run(
      "INSERT INTO discovery_attacks (id, discovery_id, author_id, summary, package_json, stage, run_json, attack_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'refutation', ?)",
      [shortId(), input.discovery.id, input.user.id, input.summary.trim(), JSON.stringify(pkg), attackStage, JSON.stringify(run), ts],
    );
    if (!heldForSandbox && !run.ok && (input.discovery.stage === "reproduced" || input.discovery.stage === "survived_attacks")) {
      const survived = input.discovery.attacks_survived + 1;
      const bonus = survived === 1 ? 8 : 4;
      await addPoints(db, input.discovery.author_id, null, bonus, "discovery_survived", input.now);
      await db.run(
        "UPDATE discoveries SET stage = 'survived_attacks', attacks_survived = ?, points_awarded = points_awarded + ?, updated_at = ? WHERE id = ?",
        [survived, bonus, ts, input.discovery.id],
      );
    }
  }
  const row = await db.get<DiscoveryRow>("SELECT * FROM discoveries WHERE id = ?", [input.discovery.id]);
  return { ok: true, discovery: row! };
}
