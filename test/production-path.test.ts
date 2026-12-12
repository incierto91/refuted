import { describe, expect, it } from "vitest";
import { canonicalHostRedirect } from "../src/brand";
import { bootDb } from "../src/boot";
import { openSqlite } from "../src/db/sqlite";
import { parseResultLine, settleRun, type ReproRunner } from "../src/lib/repro";
import { sqlStatements } from "../src/db/d1";
import { CloudReproRunner } from "../src/runner/cloud";
import { settlePending } from "../src/runner/sandbox";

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
});
