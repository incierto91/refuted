import { describe, expect, it } from "vitest";
import { canonicalHostRedirect } from "../src/brand";
import { bootDb } from "../src/boot";
import { openSqlite } from "../src/db/sqlite";
import { parseResultLine, settleRun, type ReproRunner } from "../src/lib/repro";
import { sqlStatements } from "../src/db/d1";
import { CloudReproRunner } from "../src/runner/cloud";
import { settlePending } from "../src/runner/sandbox";
import { autoPromoteExpiredRedTeam } from "../src/services/domain";

describe("production path", () => {
  it("reads REFUTED_RESULT and still accepts the legacy marker", () => {
    expect(parseResultLine('noise\nREFUTED_RESULT {"original": 2, "corrected": 4}')).toEqual({
      original: 2,
      corrected: 4,
      values: {},
    });
    expect(parseResultLine('NULLIUS_RESULT {"values": {"mean": 4}}').values).toEqual({ mean: 4 });
  });

  it("leaves a Worker submission pending and never calls it verified", async () => {
    const run = await new CloudReproRunner().run({
      kind: "script",
      runtime: "python3",
      image: "python:3.12-slim",
      script: "print('REFUTED_RESULT ' + '{\"original\": 1, \"corrected\": 2}')",
      data: [],
      claims: {
        original: { name: "original", value: 1, tolerance: 0 },
        corrected: { name: "corrected", value: 2, tolerance: 0 },
      },
    });
    expect(settleRun(run, "critique")).toEqual({ status: "pending_sandbox", rerun: 0, reason: "pending_sandbox" });
    expect(settleRun({ ok: true, logs: "" }, "critique").status).toBe("awaiting_red_team");
    expect(settleRun({ ok: true, logs: "" }, "critique").status).not.toBe("verified");
  });

  it("drops PRAGMA lines before they reach D1", () => {
    const statements = sqlStatements("PRAGMA foreign_keys = ON;\nCREATE TABLE IF NOT EXISTS demo (id TEXT);");
    expect(statements).toEqual(["CREATE TABLE IF NOT EXISTS demo (id TEXT)"]);
  });

  it("redirects www to the apex", () => {
    expect(canonicalHostRedirect("https://www.refuted.science/c/jakvxq0d?lang=es")).toBe(
      "https://refuted.science/c/jakvxq0d?lang=es",
    );
    expect(canonicalHostRedirect("https://refuted.science/agent")).toBeNull();
  });

  it("the external runner advances a stored package and does not verify it", async () => {
    const db = openSqlite(":memory:");
    await bootDb(db);
    const now = "2026-12-12T00:00:00.000Z";
    await db.run(
      `INSERT INTO users (id, handle, display_name, affiliation, created_at, updated_at) VALUES ('u1', 'demo.contributor', 'Demo', 'Refuted demonstration', ?, ?)`,
      [now, now],
    );
    await db.run(
      `INSERT INTO papers (id, title, authors_json, created_at, updated_at) VALUES ('p1', 'Fixture', '[]', ?, ?)`,
      [now, now],
    );
    await db.run(
      `INSERT INTO critiques (
        id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
        evidence_level, status, created_at, updated_at
      ) VALUES ('c1', 'p1', 'u1', 'critique', 'The published mean is 2.', 'data_error', 'Enough text for a stored package that the sandbox will rerun later.', 'Enough text for a stored package that the sandbox will rerun later.', 'demonstrated', 'pending_sandbox', ?, ?)`,
      [now, now],
    );
    await db.run(
      `INSERT INTO repro_packages (id, critique_id, spec_json, created_at) VALUES ('pkg', 'c1', ?, ?)`,
      ["{}", now],
    );
    const runner: ReproRunner = {
      name: "fake",
      async run() {
        return { ok: true, logs: "REFUTED_RESULT", original: 2, corrected: 4 };
      },
    };
    const settled = await settlePending(db, runner, new Date(now));
    expect(settled).toEqual([{ id: "c1", status: "awaiting_red_team" }]);
    const row = await db.get<{ status: string; rerun_passed: number }>("SELECT status, rerun_passed FROM critiques WHERE id = 'c1'");
    expect(row?.status).toBe("awaiting_red_team");
    expect(row?.rerun_passed).toBe(1);
    expect(row?.status).not.toBe("verified");
  });

  it("never promotes on 72h silence and settles only after 14-day author window with no active counters", async () => {
    const db = openSqlite(":memory:");
    await bootDb(db);
    const t0 = "2026-12-01T00:00:00.000Z";
    const tFresh = "2026-12-10T12:00:00.000Z";
    const t72h = new Date("2026-12-04T01:00:00.000Z"); // 73h after t0 -> MUST NOT promote
    const tCheck = new Date("2026-12-15T01:00:00.000Z"); // >14d after t0, <14d after tFresh
    await db.run(
      `INSERT INTO users (id, handle, display_name, affiliation, created_at, updated_at) VALUES ('u1', 'tester.one', 'Tester', 'Independent', ?, ?)`,
      [t0, t0],
    );
    await db.run(
      `INSERT INTO papers (id, title, authors_json, created_at, updated_at) VALUES ('p1', 'Test Study', '[]', ?, ?)`,
      [t0, t0],
    );
    // c_old: >72h, no counter -> should promote
    await db.run(
      `INSERT INTO critiques (
        id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
        evidence_level, status, rerun_passed, discovery, created_at, updated_at
      ) VALUES ('c_old', 'p1', 'u1', 'critique', 'Claim A', 'data_error', 'Technical explanation for old finding.', 'Plain summary for old finding.', 'demonstrated', 'awaiting_red_team', 1, 'original', ?, ?)`,
      [t0, t0],
    );
    // c_fresh: <72h -> should NOT promote
    await db.run(
      `INSERT INTO critiques (
        id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
        evidence_level, status, rerun_passed, discovery, created_at, updated_at
      ) VALUES ('c_fresh', 'p1', 'u1', 'critique', 'Claim B', 'data_error', 'Technical explanation for fresh finding.', 'Plain summary for fresh finding.', 'demonstrated', 'awaiting_red_team', 1, 'original', ?, ?)`,
      [tFresh, tFresh],
    );
    // c_contested: >72h, HAS active counter -> should NOT promote
    await db.run(
      `INSERT INTO critiques (
        id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
        evidence_level, status, rerun_passed, discovery, created_at, updated_at
      ) VALUES ('c_contested', 'p1', 'u1', 'critique', 'Claim C', 'data_error', 'Technical explanation for contested finding.', 'Plain summary for contested finding.', 'demonstrated', 'awaiting_red_team', 1, 'original', ?, ?)`,
      [t0, t0],
    );
    await db.run(
      `INSERT INTO critiques (
        id, paper_id, author_id, parent_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
        evidence_level, status, rerun_passed, discovery, created_at, updated_at
      ) VALUES ('c_counter', 'p1', 'u1', 'c_contested', 'counter', 'Claim C', 'other', 'Counter explanation.', 'Counter summary.', 'conjecture', 'pending_sandbox', 0, 'original', ?, ?)`,
      [tFresh, tFresh],
    );

    // At 73h silence, nothing promotes
    expect(await autoPromoteExpiredRedTeam(db, t72h)).toEqual([]);

    // Even at 14d+ of PURE SILENCE (zero counter attempts), nothing promotes!
    expect(await autoPromoteExpiredRedTeam(db, tCheck)).toEqual([]);

    // Once c_old survives a real failed counter-critique, it corroborates cleanly after 14d
    await db.run(
      `INSERT INTO critiques (
        id, paper_id, author_id, parent_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary,
        evidence_level, status, rerun_passed, discovery, created_at, updated_at
      ) VALUES ('c_failed_counter', 'p1', 'u1', 'c_old', 'counter', 'Claim A', 'other', 'Attempted counter that failed sandbox.', 'Counter failed.', 'conjecture', 'rejected', 0, 'original', ?, ?)`,
      [tFresh, tFresh],
    );
    const promoted = await autoPromoteExpiredRedTeam(db, tCheck);
    expect(promoted).toEqual(["c_old"]);

    const oldRow = await db.get<{ status: string; points_awarded: number }>("SELECT status, points_awarded FROM critiques WHERE id = 'c_old'");
    const freshRow = await db.get<{ status: string }>("SELECT status FROM critiques WHERE id = 'c_fresh'");
    const contestedRow = await db.get<{ status: string }>("SELECT status FROM critiques WHERE id = 'c_contested'");
    const userRow = await db.get<{ reputation: number; provisional_reputation: number }>("SELECT reputation, provisional_reputation FROM users WHERE id = 'u1'");
    expect(oldRow?.status).toBe("verified");
    expect(oldRow?.points_awarded ?? 0).toBeGreaterThan(0);
    expect(freshRow?.status).toBe("awaiting_red_team");
    expect(contestedRow?.status).toBe("awaiting_red_team");
    expect((userRow?.reputation ?? 0) + (userRow?.provisional_reputation ?? 0)).toBeGreaterThan(0);
  });
});
