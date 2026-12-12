import type { Db } from "../db/index";
import { shortId } from "../lib/text";

const TARGETS = new Set(["user", "paper", "field", "institution", "author"]);

export async function follow(db: Db, userId: string, targetType: string, targetId: string, now: Date): Promise<{ ok: true } | { ok: false; code: string }> {
  if (!TARGETS.has(targetType) || !targetId.trim()) return { ok: false, code: "bad_target" };
  await db.run(
    `INSERT INTO follows (id, user_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, target_type, target_id) DO NOTHING`,
    [shortId(), userId, targetType, targetId.trim(), now.toISOString()],
  );
  return { ok: true };
}

export async function unfollow(db: Db, userId: string, targetType: string, targetId: string): Promise<void> {
  await db.run("DELETE FROM follows WHERE user_id = ? AND target_type = ? AND target_id = ?", [userId, targetType, targetId]);
}

export async function notify(db: Db, userId: string, kind: string, body: string, href: string, now: Date): Promise<void> {
  if (!userId) return;
  await db.run(
    "INSERT INTO notifications (id, user_id, kind, body, href, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [shortId(), userId, kind, body.slice(0, 280), href, now.toISOString()],
  );
}

export async function quotePost(db: Db, userId: string, critiqueId: string, body: string, now: Date): Promise<{ ok: true; id: string } | { ok: false; code: string }> {
  const critique = await db.get<{ id: string; author_id: string }>("SELECT id, author_id FROM critiques WHERE id = ?", [critiqueId]);
  if (!critique) return { ok: false, code: "not_found" };
  if (body.trim().length < 2) return { ok: false, code: "text_too_short" };
  const id = shortId();
  await db.run("INSERT INTO quotes (id, user_id, critique_id, body, created_at) VALUES (?, ?, ?, ?, ?)", [
    id,
    userId,
    critiqueId,
    body.trim().slice(0, 500),
    now.toISOString(),
  ]);
  if (critique.author_id !== userId) {
    await notify(db, critique.author_id, "quote", "Someone quoted your finding.", `/c/${critiqueId}`, now);
  }
  return { ok: true, id };
}

export type TimelinePost = {
  id: string;
  kind: "finding" | "discovery" | "challenge";
  created_at: string;
  handle: string;
  display_name: string;
  is_demo: number;
  orcid: string | null;
  country: string;
  agent_name: string | null;
  agent_model: string | null;
  paper_id: string;
  paper_title: string;
  venue: string;
  year: number | null;
  citation_count: number;
  evidence_level: string;
  status: string;
  flaw_type: string;
  discovery: string;
  plain: string;
  original_result: string;
  corrected_result: string;
  reproductions: number;
  attacks: number;
  quotes: number;
  replies: number;
  rank: number;
};

export async function timeline(db: Db, input: {
  tab: "foryou" | "following" | "latest";
  userId: string | null;
  before: string | null;
  limit: number;
}): Promise<TimelinePost[]> {
  const limit = Math.min(Math.max(input.limit, 1), 30);
  const following = input.tab === "following" && input.userId;
  const order = input.tab === "latest"
    ? "created_at DESC"
    : "rank DESC, citation_count DESC, created_at DESC";
  const rows = await db.all<TimelinePost>(
    `SELECT * FROM (
       SELECT c.id, 'finding' AS kind, c.created_at, u.handle, u.display_name, u.is_demo, u.orcid, u.country,
              c.agent_name, c.agent_model, p.id AS paper_id, p.title AS paper_title, p.venue, p.year, p.citation_count,
              c.evidence_level, c.status, c.flaw_type, c.discovery, c.plain_summary AS plain, c.original_result, c.corrected_result,
              (SELECT COUNT(*) FROM critiques x WHERE x.paper_id = p.id AND x.rerun_passed = 1 AND x.author_id != c.author_id AND x.id != c.id) AS reproductions,
              (SELECT COUNT(*) FROM critiques x WHERE x.parent_id = c.id AND x.kind = 'counter' AND x.author_id != c.author_id) AS attacks,
              (SELECT COUNT(*) FROM quotes q WHERE q.critique_id = c.id) AS quotes,
              (SELECT COUNT(*) FROM critiques x WHERE x.paper_id = p.id AND x.kind = 'author_reply') AS replies,
              (CASE c.evidence_level WHEN 'demonstrated' THEN 3 WHEN 'strong' THEN 2 ELSE 1 END) * (p.citation_count + 1) AS rank
       FROM critiques c
       JOIN users u ON u.id = c.author_id
       JOIN papers p ON p.id = c.paper_id
       WHERE c.kind = 'critique' AND IFNULL(c.parent_id, '') = '' AND p.is_fixture = 0 AND u.is_demo = 0
         AND (? IS NULL OR c.created_at < ?)
         AND (? = 0 OR EXISTS (
           SELECT 1 FROM follows f WHERE f.user_id = ? AND (
             (f.target_type = 'user' AND f.target_id = u.id) OR
             (f.target_type = 'paper' AND f.target_id = p.id) OR
             (f.target_type = 'field' AND f.target_id = p.field)
           )
         ))
       UNION ALL
       SELECT p.id, 'challenge', p.created_at, '', '', 0, NULL, '',
              NULL, NULL, p.id, p.title, p.venue, p.year, p.citation_count,
              'conjecture', 'open', 'other', 'challenge', '', '', '',
              0, 0, 0, 0, p.citation_count + 1
       FROM papers p
       WHERE p.stress_test = 1 AND p.is_fixture = 0
         AND NOT EXISTS (SELECT 1 FROM critiques c WHERE c.paper_id = p.id AND c.status = 'verified' AND c.kind = 'critique')
         AND (? IS NULL OR p.created_at < ?)
         AND (? = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.user_id = ? AND f.target_type = 'paper' AND f.target_id = p.id))
     )
     ORDER BY ${order}
     LIMIT ?`,
    [
      input.before, input.before,
      following ? 1 : 0, input.userId ?? "",
      input.before, input.before,
      following ? 1 : 0, input.userId ?? "",
      limit,
    ],
  );
  return rows;
}
