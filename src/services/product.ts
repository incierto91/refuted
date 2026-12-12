import type { Db } from "../db/index";
import type { Locale } from "../brand";
import { brierScore } from "../lib/scoring";
import { shortId } from "../lib/text";
import type { CritiqueRow, PaperRow, UserRow } from "./domain";

export async function queueAuthorNotices(db: Db, paper: PaperRow, critiqueId: string, now: Date) {
  const authors = JSON.parse(paper.authors_json || "[]") as { orcid?: string | null; name?: string }[];
  for (const author of authors) {
    if (!author.orcid) continue;
    const orcid = author.orcid.replace(/^https?:\/\/orcid\.org\//, "");
    const existing = await db.get("SELECT id FROM author_notices WHERE critique_id = ? AND orcid = ?", [critiqueId, orcid]);
    if (existing) continue;
    await db.run(
      "INSERT INTO author_notices (id, paper_id, critique_id, orcid, channel, status, created_at) VALUES (?, ?, ?, ?, 'orcid', 'queued_no_mailer', ?)",
      [shortId(), paper.id, critiqueId, orcid, now.toISOString()],
    );
  }
}

export async function queueShareDraft(
  db: Db,
  input: { userId: string; critiqueId: string | null; kind: string; locale: Locale; body: string; now: Date },
) {
  const existing = input.critiqueId
    ? await db.get("SELECT id FROM share_drafts WHERE critique_id = ? AND kind = ? AND user_id = ?", [input.critiqueId, input.kind, input.userId])
    : undefined;
  if (existing) return;
  await db.run(
    "INSERT INTO share_drafts (id, user_id, critique_id, kind, locale, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'awaiting_human', ?)",
    [shortId(), input.userId, input.critiqueId, input.kind, input.locale, input.body, input.now.toISOString()],
  );
}

export function draftBody(locale: Locale, kind: string, title: string, url: string): string {
  if (locale === "es") {
    if (kind === "author_reply") return `Los autores respondieron sobre «${title}». ${url}`;
    if (kind === "survived") return `Una crítica de «${title}» sobrevivió un ataque. ${url}`;
  if (kind === "weekly") return `Paper caído de la semana: «${title}». ${url}`;
  if (kind === "ranking") return `Cambió el ranking: ${title}. ${url}`;
  if (kind === "discovery") return `Hallazgo: «${title}». ${url}`;
  return `Crítica demostrada de «${title}». ${url}`;
  }
  if (kind === "author_reply") return `The authors replied on “${title}”. ${url}`;
  if (kind === "survived") return `A critique of “${title}” survived an attack. ${url}`;
  if (kind === "weekly") return `Paper of the week: “${title}”. ${url}`;
  if (kind === "ranking") return `Ranking change: ${title}. ${url}`;
  if (kind === "discovery") return `Discovery: “${title}”. ${url}`;
  return `Demonstrated critique of “${title}”. ${url}`;
}

export async function placePrediction(db: Db, user: UserRow, critiqueId: string, probability: number, now: Date) {
  if (probability < 0 || probability > 1 || Number.isNaN(probability)) return { ok: false as const, code: "bad_confidence" };
  const critique = await db.get<CritiqueRow>("SELECT * FROM critiques WHERE id = ?", [critiqueId]);
  if (!critique) return { ok: false as const, code: "not_found" };
  if (critique.author_id === user.id) return { ok: false as const, code: "own_work" };
  await db.run(
    `INSERT INTO predictions (id, user_id, critique_id, probability, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, critique_id) DO UPDATE SET probability = excluded.probability`,
    [shortId(), user.id, critiqueId, probability, now.toISOString()],
  );
  return { ok: true as const };
}

export async function resolvePredictions(db: Db, critiqueId: string, survived: boolean, now: Date) {
  const rows = await db.all<{ id: string; user_id: string; probability: number }>(
    "SELECT id, user_id, probability FROM predictions WHERE critique_id = ? AND outcome IS NULL",
    [critiqueId],
  );
  const outcome = survived ? 1 : 0;
  for (const row of rows) {
    const score = brierScore(row.probability, outcome as 0 | 1);
    await db.run("UPDATE predictions SET outcome = ?, brier = ?, resolved_at = ? WHERE id = ?", [outcome, score, now.toISOString(), row.id]);
    await db.run("UPDATE users SET brier_sum = brier_sum + ?, brier_n = brier_n + 1 WHERE id = ?", [score, row.user_id]);
  }
}

export async function effectCounts(db: Db) {
  const rows = await db.all<{ kind: string; n: number }>("SELECT kind, COUNT(*) AS n FROM record_effects GROUP BY kind");
  const map = new Map(rows.map((row) => [row.kind, row.n]));
  return {
    correction: map.get("correction") ?? 0,
    erratum: map.get("erratum") ?? 0,
    retraction: map.get("retraction") ?? 0,
  };
}

export type RankRow = { label: string; points: number; place: number };

export async function groupedRanks(db: Db, group: "country" | "institution" | "field", sinceIso: string): Promise<RankRow[]> {
  const column = group === "country" ? "u.country" : group === "institution" ? "u.affiliation" : "p.field";
  const rows = await db.all<{ label: string; points: number }>(
    `SELECT ${column} AS label, ROUND(SUM(e.points), 1) AS points
     FROM reputation_events e
     JOIN users u ON u.id = e.user_id
     LEFT JOIN critiques c ON c.id = e.critique_id
     LEFT JOIN papers p ON p.id = c.paper_id
     WHERE u.is_demo = 0 AND e.created_at >= ? AND ${column} IS NOT NULL AND ${column} != ''
     GROUP BY label HAVING SUM(e.points) > 0
     ORDER BY points DESC LIMIT 20`,
    [sinceIso],
  );
  return rows.map((row, index) => ({ label: row.label, points: row.points, place: index + 1 }));
}

export async function zenodoDeposit(input: {
  token?: string;
  sandbox?: boolean;
  title: string;
  description: string;
  orcid?: string | null;
  creators: string;
}): Promise<{ status: string; conceptDoi: string | null; note: string }> {
  if (!input.token) {
    return {
      status: "queued_not_configured",
      conceptDoi: null,
      note: "No Zenodo token is configured. The critique is queued. No DOI was minted.",
    };
  }
  const host = input.sandbox === false ? "https://zenodo.org" : "https://sandbox.zenodo.org";
  const response = await fetch(`${host}/api/deposit/depositions`, {
    method: "POST",
    headers: { authorization: `Bearer ${input.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      metadata: {
        title: input.title,
        upload_type: "publication",
        publication_type: "other",
        description: input.description,
        creators: [{ name: input.creators, orcid: input.orcid ? `https://orcid.org/${input.orcid}` : undefined }],
      },
    }),
  });
  if (!response.ok) {
    return { status: "zenodo_error", conceptDoi: null, note: `Zenodo responded ${response.status}. No DOI was minted.` };
  }
  const payload = (await response.json()) as { conceptrecid?: string; links?: { html?: string } };
  return {
    status: "deposited_unpublished",
    conceptDoi: null,
    note: `Zenodo draft created (${payload.conceptrecid ?? "no id"}). It is not published, so it is not a DOI yet. ${payload.links?.html ?? ""}`.trim(),
  };
}
