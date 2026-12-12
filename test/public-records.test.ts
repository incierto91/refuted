import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createApp, type Deps } from "../src/app";
import { bootDb, repoRoot } from "../src/boot";
import { openSqlite } from "../src/db/sqlite";
import { cardSvg } from "../src/share/card";
import { ensureResvg, renderSvgPng } from "../src/share/raster-worker";
import { truncateSentence } from "../src/lib/text";
import { CloudReproRunner } from "../src/runner/cloud";

const HOST = "http://refuted.test";

describe("public records", () => {
  it("uses the amber accent and not the old blue", () => {
    const css = readFileSync(`${repoRoot}/public/styles.css`, "utf8");
    expect(css).toContain("--accent: #ffb020");
    expect(css).toContain("--accent: #b86e00");
    expect(css).toContain("--fragile: #a78bfa");
    expect(css).toContain("--fragile: #6d28d9");
    expect(css.toLowerCase()).not.toContain("#1d9bf0");
    expect(css.toLowerCase()).not.toContain("#1a8cd8");
    expect(css).not.toContain("29, 155, 240");
    expect(css).toContain("prefers-color-scheme: light");
    expect(readFileSync(`${repoRoot}/src/seed.ts`, "utf8")).not.toContain("not the people who found the problem");
    expect(readFileSync(`${repoRoot}/deploy/d1/seed.sql`, "utf8")).not.toContain("not the people who found the problem");
  });

  it("renders two different record cards above 10 KB", async () => {
    await ensureResvg(readFileSync(`${repoRoot}/node_modules/@resvg/resvg-wasm/index_bg.wasm`));
    const fonts = ["SourceSans3-Regular.ttf", "SourceSans3-Semibold.ttf", "SourceSerif4-Regular.ttf", "SourceSerif4-Bold.ttf"].map((name) => new Uint8Array(readFileSync(`${repoRoot}/public/fonts/${name}`)));
    const card = (title: string, claim: string) => cardSvg({
      variant: "og",
      locale: "en",
      brand: "Refuted",
      tagline: "Show the work that breaks it.",
      kicker: "refuted.science",
      title,
      claim,
      flaw: "Historical record · literature cited",
      evidence: "literature cited",
      status: "Historical record",
      statusKey: "submitted",
      handle: "incierto91",
      meta: "refuted.science",
    });
    const a = renderSvgPng(card("Growth in a Time of Debt", "2.2 percent"), fonts, 1200);
    const b = renderSvgPng(card("ChatGPT outperforms crowd workers", "8.4 points"), fonts, 1200);
    expect(a.byteLength).toBeGreaterThan(10_000);
    expect(b.byteLength).toBeGreaterThan(10_000);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
  });

  it("does not cut a description at the decimal in 2.2 percent", () => {
    const text = "The published growth rate for public debt above 90 percent of GDP is 2.2 percent, not -0.1 percent as published in the original paper.";
    const max = text.indexOf("2.2") + 2;
    const out = truncateSentence(text, max);
    expect(out).toContain("2.2 percent");
    expect(out).not.toMatch(/is 2\.(?!\d)/);
  });

  it("reattributes retraction records and does not render a demo handle", async () => {
    const db = openSqlite(":memory:");
    await bootDb(db);
    const now = "2026-12-12T00:00:00.000Z";
    await db.run(
      `INSERT INTO users (id, handle, display_name, affiliation, bio, role, is_demo, locale, created_at, updated_at)
       VALUES ('demo-user', 'demo.contributor', 'Demo Contributor', '', '', 'member', 1, 'en', ?, ?)`,
      [now, now],
    );
    await db.run(
      `INSERT INTO papers (id, title, authors_json, citation_count, doi, created_at, updated_at)
       VALUES ('paper-ret', 'Retracted paper', '[]', 10, '10.1016/S0140-6736(97)11096-0', ?, ?)`,
      [now, now],
    );
    await db.run(
      `INSERT INTO critiques (id, paper_id, author_id, kind, status, flaw_type, evidence_level, targeted_claim, technical_explanation, plain_summary, original_result, corrected_result, discovery, created_at, updated_at)
       VALUES ('edt3p481', 'paper-ret', 'demo-user', 'critique', 'verified', 'other', 'conjecture', 'claim', 'note', 'Filed by @demo.contributor.', '1', '0', 'historical_record', ?, ?)`,
      [now, now],
    );
    await db.exec(readFileSync(`${repoRoot}/migrations/0010_operator_records.sql`, "utf8"));
    const gone = await db.get("SELECT id FROM users WHERE handle = 'demo.contributor'");
    expect(gone).toBeUndefined();
    const author = await db.get<{ handle: string }>(
      "SELECT u.handle AS handle FROM critiques c JOIN users u ON u.id = c.author_id WHERE c.id = 'edt3p481'",
    );
    expect(author?.handle).toBe("incierto91");
    const cited = await db.get<{ citation_count: number }>("SELECT citation_count FROM papers WHERE id = 'paper-ret'");
    expect(cited?.citation_count).toBe(3566);
    const app = createApp({
      db,
      env: { sessionSecret: "test-secret", allowDevLogin: false, baseUrl: HOST, mailto: "openalex@refuted.science" },
      openalex: { async getByDoi() { return null; }, async getById() { return null; }, async citing() { return []; }, async searchWorks() { return []; } } as never,
      crossref: { async updates() { return { retractions: [], corrections: [] }; } },
      runner: new CloudReproRunner(),
      renderPng: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
      now: () => new Date("2026-12-12T00:00:00.000Z"),
    } satisfies Deps);
    const home = await app.request(`${HOST}/`);
    const profile = await app.request(`${HOST}/u/demo.contributor`);
    const finding = await app.request(`${HOST}/c/edt3p481`);
    expect(profile.status).toBe(404);
    const html = `${await home.text()}\n${await finding.text()}`;
    expect(html).not.toContain("demo.contributor");
    expect(html).not.toContain("@demo.");
    expect(html).toContain("See evidence records");
    await db.exec(readFileSync(`${repoRoot}/migrations/0011_retraction_numbers.sql`, "utf8"));
    const cleared = await db.get<{ original_result: string }>("SELECT original_result FROM critiques WHERE id = 'edt3p481'");
    expect(cleared?.original_result).toBe("");
    const page = await (await app.request(`${HOST}/c/edt3p481`)).text();
    expect(page).not.toContain("Before and after");
    const dupes = await db.all(
      "SELECT original_result, corrected_result, COUNT(*) AS n FROM critiques WHERE original_result != '' GROUP BY original_result, corrected_result HAVING n > 1",
    );
    expect(dupes).toEqual([]);
  });

  it("rejects a GitHub callback whose state does not match the cookie", async () => {
    const db = openSqlite(":memory:");
    await bootDb(db);
    const app = createApp({
      db,
      env: { sessionSecret: "test-secret", allowDevLogin: false, baseUrl: HOST, mailto: "openalex@refuted.science", githubClientId: "client", githubClientSecret: "secret" },
      openalex: { async getByDoi() { return null; }, async getById() { return null; }, async citing() { return []; }, async searchWorks() { return []; } } as never,
      crossref: { async updates() { return { retractions: [], corrections: [] }; } },
      runner: new CloudReproRunner(),
      renderPng: async () => new Uint8Array([0x89, 0x50]),
      now: () => new Date("2026-12-12T00:00:00.000Z"),
    } satisfies Deps);
    const start = await app.request(`${HOST}/auth/github`);
    expect(start.status).toBe(302);
    const cookie = start.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("nl_oauth_state=");
    expect(cookie.toLowerCase()).toContain("httponly");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
    const state = new URL(start.headers.get("location") ?? "").searchParams.get("state");
    const bad = await app.request(`${HOST}/auth/github/callback?code=abc&state=nope`);
    expect(bad.status).toBe(302);
    expect(bad.headers.get("location")).toContain("oauth_state");
    expect(state).toBeTruthy();
  });
});
