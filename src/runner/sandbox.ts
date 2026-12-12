import type { Db } from "../db/index";
import type { ReproPackage, ReproRunner } from "../lib/repro";
import { settleRun } from "../lib/repro";

/**
 * External sandbox. Reads critiques left at pending_sandbox, runs Python, and
 * moves them to awaiting_red_team or rejected. It never sets verified.
 */
export async function settlePending(
  db: Db,
  runner: ReproRunner,
  now: Date,
): Promise<{ id: string; status: string }[]> {
  const rows = await db.all<{ id: string; kind: string; spec_json: string }>(
    `SELECT c.id, c.kind, p.spec_json
     FROM critiques c JOIN repro_packages p ON p.critique_id = c.id
     WHERE c.status = 'pending_sandbox'`,
  );
  const out: { id: string; status: string }[] = [];
  for (const row of rows) {
    const pkg = JSON.parse(row.spec_json) as ReproPackage;
    const kind = row.kind === "counter" ? "counter" : "critique";
    const run = await runner.run(pkg);
    const next = settleRun(run, kind);
    if (next.status === "verified") {
      throw new Error("The sandbox runner must not verify a critique.");
    }
    await db.run(
      `UPDATE critiques SET status = ?, rejection_reason = ?, rerun_passed = ?, run_json = ?, updated_at = ? WHERE id = ? AND status = 'pending_sandbox'`,
      [next.status, next.reason, next.rerun, JSON.stringify(run), now.toISOString(), row.id],
    );
    out.push({ id: row.id, status: next.status });
  }
  return out;
}
