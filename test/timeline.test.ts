import { describe, expect, it } from "vitest";
import { createApp, type Deps } from "../src/app";
import { bootDb } from "../src/boot";
import { openSqlite } from "../src/db/sqlite";
import { CloudReproRunner } from "../src/runner/cloud";
import { ensureDemoUsers } from "../src/services/domain";
import { timeline } from "../src/services/social";

const HOST = "http://refuted.test";

async function db() {
  const database = openSqlite(":memory:");
  await bootDb(database);
  await ensureDemoUsers(database, new Date("2026-12-12T00:00:00.000Z"));
  return database;
}

describe("timeline", () => {
  it("orders For you by evidence and citations, and Latest by time", async () => {
    const database = await db();
    const author = await database.get<{ id: string }>("SELECT id FROM users WHERE handle = 'incierto91'");
    if (!author) throw new Error("missing incierto91");
    await database.run(
      `INSERT INTO papers (id, title, authors_json, citation_count, field, created_at, updated_at)
       VALUES ('lowcite', 'Low citation paper', '[]', 10, 'economics', '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z')`,
    );
    await database.run(
      `INSERT INTO papers (id, title, authors_json, citation_count, field, created_at, updated_at)
       VALUES ('highcite', 'High citation paper', '[]', 5000, 'economics', '2026-12-11T00:00:00.000Z', '2026-12-11T00:00:00.000Z')`,
    );
    await database.run(
      `INSERT INTO critiques (id, paper_id, author_id, kind, status, flaw_type, evidence_level, targeted_claim, technical_explanation, plain_summary, original_result, corrected_result, created_at, updated_at)
       VALUES ('newlow', 'lowcite', ?, 'critique', 'verified', 'coding_error', 'conjecture', 'claim', 'why', 'plain', '1', '2', '2026-12-12T02:00:00.000Z', '2026-12-12T02:00:00.000Z')`,
      [author.id],
    );
    await database.run(
      `INSERT INTO critiques (id, paper_id, author_id, kind, status, flaw_type, evidence_level, targeted_claim, technical_explanation, plain_summary, original_result, corrected_result, created_at, updated_at)
       VALUES ('oldhigh', 'highcite', ?, 'critique', 'verified', 'coding_error', 'demonstrated', 'claim', 'why', 'plain', '1', '2', '2026-12-11T02:00:00.000Z', '2026-12-11T02:00:00.000Z')`,
      [author.id],
    );
    const forYou = await timeline(database, { tab: "foryou", userId: null, before: null, limit: 15 });
    expect(forYou[0]?.id).toBe("oldhigh");
    const latest = await timeline(database, { tab: "latest", userId: null, before: null, limit: 15 });
    expect(latest[0]?.id).toBe("newlow");
    const home = createApp({
      db: database,
      env: { sessionSecret: "test-secret", allowDevLogin: true, baseUrl: HOST, mailto: "openalex@refuted.science" },
      openalex: { async getByDoi() { return null; }, async getById() { return null; }, async citing() { return []; }, async searchWorks() { return []; } } as never,
      crossref: { async updates() { return { retractions: [], corrections: [] }; } },
      runner: new CloudReproRunner(),
      renderPng: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      now: () => new Date("2026-12-12T00:00:00.000Z"),
    } satisfies Deps);
    const html = await (await home.request(`${HOST}/`)).text();
    expect(html).toContain("shell");
    expect(html).toContain("sticky-head");
    expect(html).toContain("search-pill");
    expect(html).toContain("rail-left");
    expect(html).toContain("tabbar");
    expect(html).not.toContain("{retractions}");
  });
});
