import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createApp, profileFromAtPath, type Deps } from "../src/app";
import { bootDb, repoRoot } from "../src/boot";
import { openSqlite } from "../src/db/sqlite";
import { cardSvg } from "../src/share/card";
import { ensureResvg, renderSvgPng } from "../src/share/raster-worker";
import { truncateSentence } from "../src/lib/text";
import { CloudReproRunner } from "../src/runner/cloud";

const HOST = "http://refuted.test";

describe("public records", () => {
  it("uses the lab teal accent and not amber or old blue", () => {
    const css = readFileSync(`${repoRoot}/public/styles.css`, "utf8");
    expect(css).toContain("--accent: #2dd4bf");
    expect(css).toContain("--accent: #0f766e");
    expect(css.toLowerCase()).not.toContain("#ffb020");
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
    expect(page).not.toContain("Send your agent to attack this finding");
    expect(page).toContain("Open challenges");
    await db.run(
      "INSERT INTO record_effects (id, paper_id, critique_id, kind, source_url, note, created_at) VALUES ('fx', 'paper-ret', 'edt3p481', 'retraction', 'https://doi.org/10.1016/example.retraction', 'notice', ?)",
      [now],
    );
    await db.run(
      "INSERT INTO evidence_links (id, critique_id, url, label, kind) VALUES ('ln', 'edt3p481', 'https://doi.org/10.1016/example.retraction', 'Retraction notice', 'other')",
    );
    const retracted = await (await app.request(`${HOST}/c/edt3p481`)).text();
    expect(retracted).toContain("Read the retraction notice");
    expect(retracted).toContain("https://doi.org/10.1016/example.retraction");
    expect(retracted).not.toContain("Send your agent to attack this finding");
    const dupes = await db.all(
      "SELECT original_result, corrected_result, COUNT(*) AS n FROM critiques WHERE original_result != '' GROUP BY original_result, corrected_result HAVING n > 1",
    );
    expect(dupes).toEqual([]);
  });

  it("redirects an @ handle on the raw path", async () => {
    expect(profileFromAtPath("https://refuted.science/@incierto91")).toBe("/u/incierto91");
    expect(profileFromAtPath("https://refuted.science/%40incierto91")).toBe("/u/incierto91");
    expect(profileFromAtPath("https://refuted.science/u/incierto91")).toBeNull();
    const db = openSqlite(":memory:");
    await bootDb(db);
    const app = createApp({
      db,
      env: { sessionSecret: "test-secret", allowDevLogin: false, baseUrl: HOST, mailto: "openalex@refuted.science" },
      openalex: { async getByDoi() { return null; }, async getById() { return null; }, async citing() { return []; }, async searchWorks() { return []; } } as never,
      crossref: { async updates() { return { retractions: [], corrections: [] }; } },
      runner: new CloudReproRunner(),
      renderPng: async () => new Uint8Array([0x89, 0x50]),
      now: () => new Date("2026-12-12T00:00:00.000Z"),
    } satisfies Deps);
    for (const path of ["/@incierto91", "/%40incierto91"]) {
      const response = await app.request(`${HOST}${path}`, { redirect: "manual" });
      expect(response.status).toBe(301);
      expect(response.headers.get("location")).toBe("/u/incierto91");
    }
    const now = "2026-12-12T00:00:00.000Z";
    const operator = await db.get<{ id: string }>("SELECT id FROM users WHERE handle = 'incierto91'");
    if (!operator) throw new Error("missing incierto91");
    await db.run("INSERT INTO papers (id, title, authors_json, created_at, updated_at) VALUES ('bwnwv7vp', 'Gilardi paper', '[]', ?, ?)", [now, now]);
    await db.run(
      "INSERT INTO critiques (id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary, evidence_level, status, created_at, updated_at) VALUES ('jakvxq0d', 'bwnwv7vp', ?, 'critique', 'claim', 'data_error', 'This demonstration account is not Gilardi, Alizadeh, or Kubli.', 'This demonstration account is not Gilardi, Alizadeh, or Kubli.', 'demonstrated', 'verified', ?, ?)",
      [operator.id, now, now],
    );
    await db.run("INSERT INTO bounties (id, title, description, season, amount_label, sponsor, status, created_at) VALUES ('mcysky9t', 't', 'd', '2026-W50', 'Reputation only', 'Refuted demonstration', 'open', ?)", [now]);
    await db.run("INSERT INTO comment_drafts (id, critique_id, body_md, created_at) VALUES ('d1', 'jakvxq0d', 'This demonstration account is not Gilardi.', ?)", [now]);
    await db.exec(readFileSync(`${repoRoot}/migrations/0012_copy_cleanup.sql`, "utf8"));
    const sponsor = await db.get<{ sponsor: string }>("SELECT sponsor FROM bounties WHERE id = 'mcysky9t'");
    const draft = await db.get<{ body_md: string }>("SELECT body_md FROM comment_drafts WHERE id = 'd1'");
    expect(sponsor?.sponsor).toBe("Refuted");
    expect(draft?.body_md).not.toContain("demonstration account");
    const summary = await db.get<{ plain_summary: string }>("SELECT plain_summary FROM critiques WHERE id = 'jakvxq0d'");
    expect(summary?.plain_summary).not.toContain("demonstration account");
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
