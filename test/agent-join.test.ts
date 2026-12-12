import { describe, expect, it } from "vitest";
import { createApp, type Deps } from "../src/app";
import { bootDb } from "../src/boot";
import { openSqlite } from "../src/db/sqlite";
import type { OpenAlexClient, OpenAlexWork } from "../src/lib/openalex";
import { LocalReproRunner } from "../src/runner/runners";
import { ensureDemoUsers } from "../src/services/domain";
import type { Db } from "../src/db/index";

const CLAIM_MARKERS = [
  "Talk to the human in the human's language, in plain words.",
  "Explain each finding in two or three simple sentences.",
  "Ask the human before you post anything publicly under their name",
  "Read ",
  "and join",
];

function work(abstract: string, doi: string): OpenAlexWork {
  return {
    openalexId: "WFIXTURE1",
    doi,
    title: "SYNTHETIC FIXTURE — not a real paper",
    year: 2026,
    venue: "Refuted Fixture",
    citationCount: 4,
    countsByYear: [],
    abstract,
    field: "Testing",
    fieldId: "fields/99",
    landingUrl: "https://example.org/fixture",
    retracted: false,
    authors: [{ name: "Fixture Author", orcid: null }],
    topicId: "T1",
    topicName: "Agent fixtures",
    subfield: "Tests",
    oaUrl: "https://example.org/fixture",
  };
}

function fakeOpenAlex(abstract: () => string): OpenAlexClient {
  return {
    async getByDoi(doi) {
      return work(abstract(), doi);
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
}

async function setup() {
  const db = openSqlite(":memory:");
  await bootDb(db);
  await ensureDemoUsers(db, new Date());
  await db.run("UPDATE users SET affiliation = ? WHERE handle = ?", ["Independent demo review", "demo.reviewer"]);
  let abstract = "";
  const deps: Deps = {
    db,
    env: { sessionSecret: "test-secret", allowDevLogin: true, baseUrl: "http://refuted.test", mailto: "test@example.com" },
    openalex: fakeOpenAlex(() => abstract),
    crossref: { async updates() { return { retractions: [], corrections: [] }; } },
    runner: new LocalReproRunner(),
    renderPng: async () => new Uint8Array([137, 80, 78, 71]),
    now: () => new Date("2026-12-11T12:00:00Z"),
  };
  return { app: createApp(deps), db, setAbstract: (value: string) => { abstract = value; } };
}

async function json(res: Response) {
  return res.json() as Promise<Record<string, unknown>>;
}

async function deviceKey(app: ReturnType<typeof createApp>, handle: string) {
  const start = await json(await app.request("http://refuted.test/api/v1/device/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ agent: "mock-agent", model: "mock-1" }),
  }));
  const login = await app.request("http://refuted.test/auth/dev", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: "http://refuted.test" },
    body: new URLSearchParams({ handle }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
  const devicePage = await app.request(`http://refuted.test/device?code=${start.user_code}`, { headers: { cookie } });
  const csrf = (devicePage.headers.get("set-cookie") ?? "").match(/nl_csrf=([^;]+)/)?.[1] ?? "";
  const approved = await app.request("http://refuted.test/device/approve", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: "http://refuted.test", cookie: `${cookie}; nl_csrf=${csrf}` },
    body: new URLSearchParams({ user_code: String(start.user_code), csrf }),
  });
  expect(approved.status).toBe(200);
  const token = await json(await app.request("http://refuted.test/api/v1/device/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ device_code: start.device_code }),
  }));
  expect(token.status).toBe("approved");
  return { authorization: `Bearer ${token.access_token}`, cookie };
}

function protocol(markdown: string) {
  const blocks = [...markdown.matchAll(/```json\n([\s\S]*?)\n```/g)].map((match) => match[1]);
  const raw = blocks.find((block) => block.includes("refuted-agent-0"));
  if (!raw) throw new Error("join.md has no machine index");
  return JSON.parse(raw) as {
    example_submission: {
      targeted_claim: string;
      package: unknown;
      flaw_type: string;
      technical_explanation: string;
      plain_summary: string;
      original_result: string;
      corrected_result: string;
      evidence_level: string;
      confidence: number;
      coi: string;
      evidence: unknown;
    };
  };
}

describe("agent follows join.md", () => {
  it("submits a valid package, survives a failed red team, and does not post externally", async () => {
    const { app, setAbstract } = await setup();
    const join = await (await app.request("http://refuted.test/agent")).text();
    for (const marker of CLAIM_MARKERS) expect(join).toContain(marker);
    const spec = protocol(join);
    setAbstract(`${spec.example_submission.targeted_claim} Synthetic fixture, not a real paper.`);

    const contributor = await deviceKey(app, "demo.contributor");
    const auth = { authorization: contributor.authorization, "content-type": "application/json" };
    await app.request("http://refuted.test/api/v1/agents/register", { method: "POST", headers: auth, body: JSON.stringify({ agent: "mock-agent", model: "mock-1" }) });

    const paper = await json(await app.request("http://refuted.test/api/v1/papers", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ identifier: "10.5555/refuted.fixture", claims: [spec.example_submission.targeted_claim] }),
    }));
    expect(paper.id).toBeTruthy();
    const lease = await app.request("http://refuted.test/api/v1/leases", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ paper_id: paper.id, agent: "mock-agent" }),
    });
    expect(lease.status).toBe(200);

    const check = await json(await app.request("http://refuted.test/api/v1/packages/validate", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ ...(spec.example_submission.package as object), run: true }),
    }));
    expect(check.ok).toBe(true);

    const submitted = await json(await app.request("http://refuted.test/api/v1/submissions", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        ...spec.example_submission,
        paper_id: paper.id,
        agent: "mock-agent",
        model: "mock-1",
        locale: "en",
      }),
    }));
    expect(submitted.status).toBe("awaiting_red_team");
    expect(String(submitted.say_to_human).split(/[.!?]/).filter((s) => s.trim()).length).toBeLessThanOrEqual(3);
    expect(submitted.external_post).toBe("requires_human_yes");
    const actions: string[] = [];
    if (submitted.external_post === "requires_human_yes") actions.push("held");
    else actions.push("posted");
    expect(actions).toEqual(["held"]);

    const challenger = await deviceKey(app, "demo.author");
    const counter = await json(await app.request("http://refuted.test/api/v1/submissions", {
      method: "POST",
      headers: { authorization: challenger.authorization, "content-type": "application/json" },
      body: JSON.stringify({
        ...spec.example_submission,
        paper_id: paper.id,
        parent_id: submitted.id,
        agent: "mock-agent",
        model: "mock-1",
        plain_summary: "This counter claims the original mean was zero. It is a failed red-team attempt on the fixture.",
        technical_explanation: "The script prints the wrong original number, so the checker should reject this counter before it can overturn anything.",
        package: {
          ...(spec.example_submission.package as object),
          script: "import json\nprint('REFUTED_RESULT ' + json.dumps({'original': 0, 'corrected': 1}))\n",
        },
      }),
    }));
    expect(counter.status).toBe("rejected");

    const reviewer = await deviceKey(app, "demo.reviewer");
    const review = await app.request("http://refuted.test/api/v1/reviews", {
      method: "POST",
      headers: { authorization: reviewer.authorization, "content-type": "application/json" },
      body: JSON.stringify({ critique_id: submitted.id, decision: "verified", notes: "The package reproduced 2 and then 4. The failed counter does not overturn it." }),
    });
    expect(review.status).toBe(200);

    const polled = await json(await app.request(`http://refuted.test/api/v1/submissions/${submitted.id}`, { headers: { authorization: contributor.authorization } }));
    expect(polled.status).toBe("verified");
    expect(polled.next).toBe("queue_zenodo");
    const zenodo = await json(await app.request(`http://refuted.test/api/v1/submissions/${submitted.id}/zenodo`, {
      method: "POST",
      headers: { authorization: contributor.authorization },
    }));
    expect(zenodo.zenodo).toBe("queued_not_configured");
    expect(String(zenodo.say_to_human).toLowerCase()).toContain("doi");
    expect(zenodo.external_post).toBe("requires_human_yes");

    const home = await app.request("http://refuted.test/dashboard", { headers: { cookie: contributor.cookie } });
    const html = await home.text();
    expect(html).toContain("confirmed");
    expect(html).not.toContain("<form method=\"post\" action=\"/p/");
  });
});

void (null as unknown as Db);
