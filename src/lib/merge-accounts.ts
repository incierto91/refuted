import type { Db } from "../db/index";

type FullUser = {
  id: string;
  handle: string;
  display_name: string;
  email: string | null;
  github: string;
  google_sub: string | null;
  x_id: string | null;
  orcid: string | null;
  country: string;
  affiliation: string;
  bio: string;
  reputation: number;
  provisional_reputation: number;
  brier_sum: number;
  brier_n: number;
};

/**
 * Safely merges all scientific records, agents, API keys, and provider identities
 * from `sourceId` into `targetId`, then removes the duplicate `sourceId` row.
 */
export async function mergeUserInto(db: Db, targetId: string, sourceId: string, now: Date): Promise<boolean> {
  if (!targetId || !sourceId || targetId === sourceId) return false;
  const target = await db.get<FullUser>("SELECT * FROM users WHERE id = ?", [targetId]);
  const source = await db.get<FullUser>("SELECT * FROM users WHERE id = ?", [sourceId]);
  if (!target || !source) return false;

  const ts = now.toISOString();

  // 1. Reassign all non-unique foreign key rows
  const simpleUpdates: [string, string][] = [
    ["critiques", "author_id"],
    ["papers", "created_by"],
    ["reviews", "reviewer_id"],
    ["reputation_events", "user_id"],
    ["agent_registrations", "user_id"],
    ["api_keys", "user_id"],
    ["device_grants", "user_id"],
    ["leases", "user_id"],
    ["activity", "actor_id"],
    ["quotes", "user_id"],
    ["share_drafts", "user_id"],
    ["notifications", "user_id"],
    ["stakes", "user_id"],
    ["reports", "reporter_id"],
  ];

  // Clear conflicting idempotency_key on source critiques if target already has the same key
  await db.run(
    `UPDATE critiques SET idempotency_key = NULL
     WHERE author_id = ? AND idempotency_key IS NOT NULL
       AND idempotency_key IN (SELECT idempotency_key FROM critiques WHERE author_id = ? AND idempotency_key IS NOT NULL)`,
    [sourceId, targetId],
  );

  for (const [table, col] of simpleUpdates) {
    await db.run(`UPDATE ${table} SET ${col} = ? WHERE ${col} = ?`, [targetId, sourceId]);
  }

  // 2. Reassign rows with UNIQUE constraints (skip duplicates safely)
  await db.run(
    `DELETE FROM badges WHERE user_id = ? AND badge IN (SELECT badge FROM badges WHERE user_id = ?)`,
    [sourceId, targetId],
  );
  await db.run(`UPDATE badges SET user_id = ? WHERE user_id = ?`, [targetId, sourceId]);

  await db.run(
    `DELETE FROM predictions WHERE user_id = ? AND critique_id IN (SELECT critique_id FROM predictions WHERE user_id = ?)`,
    [sourceId, targetId],
  );
  await db.run(`UPDATE predictions SET user_id = ? WHERE user_id = ?`, [targetId, sourceId]);

  await db.run(
    `DELETE FROM follows WHERE user_id = ? AND (target_type || ':' || target_id) IN (SELECT target_type || ':' || target_id FROM follows WHERE user_id = ?)`,
    [sourceId, targetId],
  );
  await db.run(`UPDATE follows SET user_id = ? WHERE user_id = ?`, [targetId, sourceId]);

  // 3. Free unique identity columns on source before copying to target
  await db.run(
    `UPDATE users SET email = NULL, google_sub = NULL, x_id = NULL, orcid = NULL, github = '' WHERE id = ?`,
    [sourceId],
  );

  // 4. Copy missing profile & provider fields + sum reputation
  const nextEmail = target.email || source.email || null;
  const nextGithub = target.github || source.github || "";
  const nextGoogle = target.google_sub || source.google_sub || null;
  const nextX = target.x_id || source.x_id || null;
  const nextOrcid = target.orcid || source.orcid || null;
  const nextCountry = target.country || source.country || "";
  const nextAffiliation = target.affiliation || source.affiliation || "";
  const nextBio = target.bio || source.bio || "";
  const nextRep = Number(target.reputation || 0) + Number(source.reputation || 0);
  const nextProv = Number(target.provisional_reputation || 0) + Number(source.provisional_reputation || 0);
  const nextBrierSum = Number(target.brier_sum || 0) + Number(source.brier_sum || 0);
  const nextBrierN = Number(target.brier_n || 0) + Number(source.brier_n || 0);

  await db.run(
    `UPDATE users
     SET email = ?, github = ?, google_sub = ?, x_id = ?, orcid = ?,
         country = ?, affiliation = ?, bio = ?,
         reputation = ?, provisional_reputation = ?, brier_sum = ?, brier_n = ?, updated_at = ?
     WHERE id = ?`,
    [
      nextEmail, nextGithub, nextGoogle, nextX, nextOrcid,
      nextCountry, nextAffiliation, nextBio,
      nextRep, nextProv, nextBrierSum, nextBrierN, ts,
      targetId,
    ],
  );

  // 5. Remove now-empty duplicate source account
  await db.run("DELETE FROM users WHERE id = ?", [sourceId]);
  return true;
}
