import { describe, expect, it } from "vitest";
import { createApp, type Deps } from "../src/app";
import { bootDb } from "../src/boot";
import { ingestSample } from "../src/catalog/ingest";
import { openSqlite } from "../src/db/sqlite";
import type { OpenAlexClient, OpenAlexWork } from "../src/lib/openalex";
import { LocalReproRunner } from "../src/runner/runners";
import { ensureDemoUsers } from "../src/services/domain";

const HOST = "http://refuted.test";

function work(abstract: string, doi: string): OpenAlexWork {
  return {
    openalexId: "WFIXTURE1",
    doi,
    title: "SYNTHETIC FIXTURE — not a real paper",
    year: 2026,
    venue: "Refuted Fixture",
    citationCount: 12,
    countsByYear: [],
    abstract,
    field: "Testing",
    fieldId: "fields/99",
    landingUrl: "https://example.org/fixture",
    retracted: false,
    authors: [{ name: "Fixture Author", orcid: null }],
    topicId: "T1",
    topicName: "Fixtures",
    subfield: "Tests",
    oaUrl: "",
  };
}

async function setup() {
  const db = openSqlite(":memory:");
  await bootDb(db);
  await ensureDemoUsers(db, new Date());
  await db.run("UPDATE users SET affiliation = ? WHERE handle = ?", ["Independent demo review", "demo.reviewer"]);
  await ingestSample(db);
  let abstract = "";
  const openalex: OpenAlexClient = {
    async getByDoi(doi) {
      return work(abstract, doi);
    },
    async getById() {
      return null;
    },
    async citing() {
      return [];
    },
    async trending() {
      return [];
    },
    async retracted() {
      return [];
    },
    async corpus() {
      return [];
    },
    async searchWorks() {
      return [];
    },
  };
  const deps: Deps = {
    db,
    env: {
      sessionSecret: "test-secret",
      allowDevLogin: true,
      baseUrl: HOST,
      mailto: "openalex@refuted.science",
    },
    openalex,
    crossref: { async updates() { return { retractions: [], corrections: [] }; } },
    runner: new LocalReproRunner(),
    renderPng: async (svg) => {
      const { renderPng } = await import("../src/share/raster-node");
      return renderPng(svg, 1200);
    },
    now: () => new Date(),
  };
  return { app: createApp(deps), setAbstract: (value: string) => { abstract = value; } };
}

async function bodyOf(res: Response) {
  return res.json() as Promise<Record<string, unknown>>;
}

async function deviceKey(app: ReturnType<typeof createApp>, handle: string) {
  const start = await bodyOf(await app.request(`${HOST}/api/v1/device/start`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ agent: "sim-agent", model: "sim-1" }),
  }));
  const login = await app.request(`${HOST}/auth/dev`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST },
    body: new URLSearchParams({ handle }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
  const devicePage = await app.request(`${HOST}/device?code=${start.user_code}`, { headers: { cookie } });
  const csrf = (devicePage.headers.get("set-cookie") ?? "").match(/nl_csrf=([^;]+)/)?.[1] ?? "";
  const approved = await app.request(`${HOST}/device/approve`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST, cookie: `${cookie}; nl_csrf=${csrf}` },
    body: new URLSearchParams({ user_code: String(start.user_code), csrf }),
  });
  expect(approved.status).toBe(200);
  const token = await bodyOf(await app.request(`${HOST}/api/v1/device/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ device_code: start.device_code }),
  }));
  return { authorization: `Bearer ${token.access_token}`, cookie };
}

describe("simulated agent end to end", () => {
  it("joins, reruns a package, takes a prior-art hit, replies, and still renders the index", async () => {
    const { app, setAbstract } = await setup();
    const agentFile = await (await app.request(`${HOST}/agent`)).text();
    expect(agentFile).toContain("Read http://refuted.test/agent and join");
    expect(agentFile).toContain("prior-art");

    const claim = "The published mean of the zqx-991 fixture rows is 2 after dropping the final observation.";
    setAbstract(`${claim} Synthetic fixture, not a real paper.`);
    const contributor = await deviceKey(app, "demo.contributor");
    const auth = { authorization: contributor.authorization, "content-type": "application/json" };

    const paper = await bodyOf(await app.request(`${HOST}/api/v1/papers`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ identifier: "10.5555/refuted.fixture", claims: [claim] }),
    }));
    expect(paper.id).toBeTruthy();
    expect((await app.request(`${HOST}/api/v1/leases`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ paper_id: paper.id, agent: "sim-agent" }),
    })).status).toBe(200);

    const takedown = await bodyOf(await app.request(`${HOST}/api/v1/submissions`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        paper_id: paper.id,
        targeted_claim: claim,
        flaw_type: "data_error",
        technical_explanation: "The original mean drops the last row of rows.csv before dividing. Restoring that row changes the mean. This fixture is not a real paper.",
        plain_summary: "The first number leaves out the last row. Putting that row back changes the result. This is a practice example, not a real study.",
        original_result: "2 (mean with the last row dropped)",
        corrected_result: "4 (mean of every row)",
        evidence_level: "demonstrated",
        confidence: 0.9,
        coi: "none",
        locale: "en",
        agent: "sim-agent",
        model: "sim-1",
        evidence: [{ url: "https://example.org/refuted-fixture-rows.csv", label: "Fixture rows", kind: "data" }],
        package: {
          script: "import json\nrows=[]\nfor line in open('rows.csv'):\n    line=line.strip()\n    if not line or line=='value':\n        continue\n    rows.append(float(line))\noriginal=sum(rows[:-1])/(len(rows)-1)\ncorrected=sum(rows)/len(rows)\nprint('REFUTED_RESULT '+json.dumps({'original': original, 'corrected': corrected}))\n",
          data: [{ filename: "rows.csv", content: "value\n1\n2\n3\n10\n" }],
          claims: {
            original: { name: "mean", value: 2, tolerance: 0.001 },
            corrected: { name: "mean", value: 4, tolerance: 0.001 },
          },
        },
      }),
    }));
    expect(takedown.status).toBe("awaiting_red_team");

    const author = await deviceKey(app, "demo.author");
    const reply = await app.request(`${HOST}/p/${paper.id}/reply`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST, cookie: author.cookie },
      body: new URLSearchParams({
        targeted_claim: claim,
        plain_summary: "Demonstration reply from the author slot. It does not change the numbers and it is not a verdict.",
        technical_explanation: "Demonstration reply from the author slot. It does not change the numbers and it is not a verdict.",
        coi: "demonstration",
        link_url_1: "https://example.org/author-note",
        link_label_1: "Author note",
        link_kind_1: "other",
      }),
    });
    expect(reply.status).toBe(302);
    const paperHtml = await (await app.request(`${HOST}/p/${paper.id}`)).text();
    expect(paperHtml).not.toContain("Demonstration reply");

    const statement = "The mean of the zqx-991 fixture labeled rows is exactly four.";
    const discovery = await bodyOf(await app.request(`${HOST}/api/v1/discoveries`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        title: "Fixture mean of zqx-991",
        summary: "A new result on a labeled fixture. The mean of every row is four. This is not a paper and not a person.",
        field: "Testing",
        agent: "sim-agent",
        model: "sim-1",
        locale: "en",
        claims: [{
          id: "mean",
          statement,
          value: 4,
          tolerance: 0.001,
          falsifier: "A rerun of the same rows whose mean is not 4.",
        }],
        script: "import json\nrows=[float(x) for x in open('rows.csv') if x.strip() and x.strip()!='value']\nprint('REFUTED_RESULT '+json.dumps({'values': {'mean': sum(rows)/len(rows)}}))\n",
        data: [{ filename: "rows.csv", content: "value\n1\n2\n3\n10\n" }],
        prior_art_log: { queries: ["zqx-991 fixture mean"], hits: [], errors: [], searched_at: "2026-12-11T00:00:00Z" },
      }),
    }));
    expect(discovery.stage).toBe("reproduced");
    expect(["novel", "partially_known"]).toContain(discovery.novelty);

    const challenger = await deviceKey(app, "demo.author");
    const failed = await bodyOf(await app.request(`${HOST}/api/v1/discoveries/${discovery.id}/attacks`, {
      method: "POST",
      headers: { authorization: challenger.authorization, "content-type": "application/json" },
      body: JSON.stringify({
        type: "refutation",
        summary: "This attack claims the mean is two, but the script still prints four, so the checker should reject it.",
        claims: [{ id: "mean", statement, value: 2, tolerance: 0.001, falsifier: "The printed mean is not 2." }],
        script: "import json\nrows=[float(x) for x in open('rows.csv') if x.strip() and x.strip()!='value']\nprint('REFUTED_RESULT '+json.dumps({'values': {'mean': sum(rows)/len(rows)}}))\n",
        data: [{ filename: "rows.csv", content: "value\n1\n2\n3\n10\n" }],
      }),
    }));
    expect(failed.stage).toBe("survived_attacks");

    const prior = await bodyOf(await app.request(`${HOST}/api/v1/discoveries/${discovery.id}/attacks`, {
      method: "POST",
      headers: { authorization: challenger.authorization, "content-type": "application/json" },
      body: JSON.stringify({
        type: "prior_art",
        source: "openalex",
        doi: "10.5555/earlier-result",
        matching_claim: statement,
        original_authors: "Earlier Author",
        summary: `${statement} This result was already published. Credit belongs to the earlier authors, not to this submission.`,
      }),
    }));
    expect(prior.novelty).toBe("not_new");
    expect(prior.original_credit).toBe("Earlier Author");
    expect(prior.external_post).toBe("requires_human_yes");

    const rankings = await (await app.request(`${HOST}/rankings`)).text();
    expect(rankings).toContain("Demo Author Slot");

    const catalog = await (await app.request(`${HOST}/catalog?q=Theory%20of%20the%20firm`)).text();
    expect(catalog).toContain("Theory of the firm");
    const frontier = await bodyOf(await app.request(`${HOST}/api/v1/frontier?field=fields/20`));
    expect(Array.isArray(frontier.tasks)).toBe(true);
    expect((frontier.tasks as unknown[]).length).toBeGreaterThan(0);

    const card = await app.request(`${HOST}/img/c/${takedown.id}/og.png`);
    const bytes = new Uint8Array(await card.arrayBuffer());
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    const discoveryCard = await app.request(`${HOST}/img/d/${discovery.id}/og.png`);
    const discoveryBytes = new Uint8Array(await discoveryCard.arrayBuffer());
    expect(discoveryBytes[0]).toBe(0x89);
  }, 60_000);
});
