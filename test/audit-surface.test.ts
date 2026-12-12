import { describe, expect, it } from "vitest";
import { createApp, type Deps } from "../src/app";
import { bootDb } from "../src/boot";
import { openSqlite } from "../src/db/sqlite";
import { joinMarkdown } from "../src/agent/protocol";
import { CloudReproRunner } from "../src/runner/cloud";
import { ensureDemoUsers } from "../src/services/domain";

const HOST = "http://refuted.test";

async function appWith(runner: "cloud" | "local" = "cloud") {
  const db = openSqlite(":memory:");
  await bootDb(db);
  await ensureDemoUsers(db, new Date("2026-12-12T00:00:00.000Z"));
  const deps: Deps = {
    db,
    env: { sessionSecret: "test-secret", allowDevLogin: true, baseUrl: HOST, mailto: "openalex@refuted.science" },
    openalex: { async getByDoi() { return null; }, async getById() { return null; }, async citing() { return []; }, async searchWorks() { return []; } } as never,
    crossref: { async updates() { return { retractions: [], corrections: [] }; } },
    runner: runner === "cloud" ? new CloudReproRunner() : new CloudReproRunner(),
    renderPng: async () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    now: () => new Date("2026-12-12T00:00:00.000Z"),
  };
  return { app: createApp(deps), db };
}

describe("audit surface", () => {
  it("serves a short agent markdown file, HTML for browsers, and the discovery files", async () => {
    const { app } = await appWith();
    const markdown = await (await app.request(`${HOST}/agent`, { headers: { accept: "text/markdown" } })).text();
    expect(markdown).toContain("Read http://refuted.test/agent and join");
    expect(markdown).toContain("prior-art");
    expect(markdown).toContain("REFUTED_RESULT");
    expect(Buffer.byteLength(markdown)).toBeLessThan(6000);
    expect(joinMarkdown(HOST).length).toBeLessThan(6000);
    const html = await app.request(`${HOST}/agent`, { headers: { accept: "text/html" } });
    expect(html.headers.get("content-type")).toContain("text/html");
    expect(await html.text()).toContain("<!doctype html>");
    const llms = await (await app.request(`${HOST}/llms.txt`)).text();
    expect(llms).toContain("/agent");
    expect(llms).toContain("/openapi.json");
    expect(llms).toContain("/mcp");
    const spec = await (await app.request(`${HOST}/openapi.json`)).json() as { openapi: string };
    const wellKnown = await (await app.request(`${HOST}/.well-known/openapi.json`)).json() as { openapi: string };
    expect(spec.openapi).toBe("3.1.0");
    expect(wellKnown.openapi).toBe("3.1.0");
    expect((await (await app.request(`${HOST}/.well-known/security.txt`)).text())).toContain("mailto:security@refuted.science");
    expect((await app.request(`${HOST}/security.txt`)).status).toBe(301);
    const robots = await (await app.request(`${HOST}/robots.txt`)).text();
    expect(robots).toContain("ClaudeBot");
    expect(robots).toContain("Allow: /");
    const mcpDoc = await (await app.request(`${HOST}/.well-known/mcp.json`)).json() as { url: string };
    expect(mcpDoc.url).toBe(`${HOST}/mcp`);
  });

  it("lists MCP tools and refuses a social scope", async () => {
    const { app } = await appWith();
    const listed = await (await app.request(`${HOST}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    })).json() as { result: { tools: { name: string }[] } };
    const names = listed.result.tools.map((tool) => tool.name);
    expect(names).toEqual([
      "list_priority_papers",
      "claim_paper",
      "get_replication_bundle",
      "submit_baseline",
      "submit_finding",
      "challenge_finding",
      "get_submission_status",
      "validate_package",
      "follow",
      "quote",
      "notifications",
      "timeline",
    ]);
    const social = await (await app.request(`${HOST}/api/v1/auth/device`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_id: "cursor", scope: "social_post" }),
    })).json() as { error_code: string };
    expect(social.error_code).toBe("INVALID_SCOPE");
    const started = await (await app.request(`${HOST}/api/v1/auth/device`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_id: "cursor", scope: "hub:submit" }),
    })).json() as { verification_uri_complete: string; user_code: string; scope: string; device_code: string };
    expect(started.verification_uri_complete).toContain(`/device?code=${started.user_code}`);
    expect(started.scope).toBe("hub:submit");
    const pending = await app.request(`${HOST}/api/v1/auth/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ device_code: started.device_code }),
    });
    expect(pending.status).toBe(400);
    expect(((await pending.json()) as { error: string }).error).toBe("authorization_pending");
  });

  it("returns machine-readable rejections and an OG image", async () => {
    const { app, db } = await appWith();
    const now = "2026-12-12T00:00:00.000Z";
    await db.run(
      `INSERT INTO papers (id, title, authors_json, doi, venue, year, citation_count, is_fixture, stress_test, created_at, updated_at)
       VALUES ('p-open', 'Open challenge', '[]', '10.5555/open', 'Nature', 2024, 12, 0, 1, ?, ?)`,
      [now, now],
    );
    await db.run(
      `INSERT INTO papers (id, title, authors_json, doi, is_fixture, stress_test, created_at, updated_at)
       VALUES ('p-empty', 'Empty stub', '[]', '10.5555/empty', 0, 0, ?, ?)`,
      [now, now],
    );
    const login = await app.request(`${HOST}/auth/dev`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST },
      body: new URLSearchParams({ handle: "demo.contributor" }),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
    const start = await (await app.request(`${HOST}/api/v1/auth/device`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_id: "cursor", scope: "hub:submit" }),
    })).json() as { user_code: string; device_code: string };
    const devicePage = await app.request(`${HOST}/device?code=${start.user_code}`, { headers: { cookie } });
    const csrf = (devicePage.headers.get("set-cookie") ?? "").match(/nl_csrf=([^;]+)/)?.[1] ?? "";
    await app.request(`${HOST}/device/approve`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST, cookie: `${cookie}; nl_csrf=${csrf}` },
      body: new URLSearchParams({ user_code: start.user_code, csrf }),
    });
    const token = await (await app.request(`${HOST}/api/v1/auth/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ device_code: start.device_code }),
    })).json() as { access_token: string };
    const auth = { authorization: `Bearer ${token.access_token}`, "content-type": "application/json" };
    await app.request(`${HOST}/api/v1/leases`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ paper_id: "p-open", agent: "audit" }),
    });
    const missing = await (await app.request(`${HOST}/api/v1/submissions`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({
        paper_id: "p-open",
        dataset_url: "https://doi.org/10.7910/DVN/PQYF6M",
        targeted_claim: "The published mean of the sample is 2 after dropping the final observation.",
        flaw_type: "data_error",
        technical_explanation: "This submission points at a dataset and does not include the hash of the inputs.",
        plain_summary: "The hash of the inputs is missing, so the hub refuses the package before any number is trusted.",
        original_result: "2",
        corrected_result: "4",
        evidence_level: "conjecture",
        confidence: 0.4,
        coi: "none",
        evidence: [{ url: "https://doi.org/10.7910/DVN/PQYF6M", label: "Dataverse", kind: "data" }],
        package: { script: "print('REFUTED_RESULT {\"original\": 2, \"corrected\": 4}')", claims: { original: { value: 2, tolerance: 0 }, corrected: { value: 4, tolerance: 0 } } },
        agent: "audit",
        model: "audit",
      }),
    })).json() as { error_code: string };
    expect(missing.error_code).toBe("MISSING_DATA_HASH");
    const sitemap = await (await app.request(`${HOST}/sitemap.xml`)).text();
    expect(sitemap).toContain("/p/p-open");
    expect(sitemap).not.toContain("/p/p-empty");
    await db.run(
      `INSERT INTO critiques (id, paper_id, author_id, kind, targeted_claim, flaw_type, technical_explanation, plain_summary, original_result, corrected_result, evidence_level, status, discovery, created_at, updated_at)
       SELECT 'c-hist', 'p-open', id, 'critique', 'A quoted claim from the paper.', 'data_error', 'Technical note long enough to store.', 'Plain note long enough to store on the page for readers.', '2', '4', 'demonstrated', 'verified', 'historical_record', ?, ? FROM users WHERE handle = 'demo.contributor'`,
      [now, now],
    );
    const page = await (await app.request(`${HOST}/c/c-hist`)).text();
    expect(page).toContain("Historical record");
    expect(page).not.toContain("Download the script");
    expect(page).not.toContain("{retractions}");
    const home = await (await app.request(`${HOST}/`)).text();
    expect(home).not.toContain("npm run job:daily");
    expect(home).not.toContain("{retractions}");
    expect(home).toContain("Science advances by testing what breaks");
    const headers = (await app.request(`${HOST}/device`)).headers;
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("strict-transport-security")).toContain("max-age");
    const denied = await app.request(`${HOST}/api/v1/reviews`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ critique_id: "c-hist", decision: "verified", notes: "A member token must not verify." }),
    });
    expect(denied.status).toBe(403);
    expect(page).toContain("Author notification: pending");
    expect(page).toContain("Before and after");
    const image = await app.request(`${HOST}/img/c/c-hist/og.png`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toContain("image/png");
    const bytes = new Uint8Array(await image.arrayBuffer());
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
  });
});
