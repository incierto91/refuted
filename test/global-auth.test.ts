import { describe, expect, test } from "vitest";
import { createApp } from "../src/app";
import { openSqlite } from "../src/db/sqlite";
import { bootDb } from "../src/boot";
import { CloudReproRunner } from "../src/runner/cloud";
import { hashPassword, verifyPassword } from "../src/lib/password";
import { mergeUserInto } from "../src/lib/merge-accounts";

async function makeApp(extraEnv: Record<string, unknown> = {}) {
  const db = openSqlite(":memory:");
  await bootDb(db);
  return createApp({
    db,
    env: {
      sessionSecret: "test-secret-0123456789",
      allowDevLogin: false,
      baseUrl: "https://refuted.science",
      mailto: "test@refuted.science",
      githubClientId: "gh-id",
      githubClientSecret: "gh-sec",
      googleClientId: "g-id",
      googleClientSecret: "g-sec",
      xClientId: "x-id",
      xClientSecret: "x-sec",
      orcidClientId: "o-id",
      orcidClientSecret: "o-sec",
      ...extraEnv,
    },
    openalex: { lookupDoi: async () => null, lookupOpenAlex: async () => null, searchWorks: async () => [] } as never,
    crossref: { lookupDoi: async () => null } as never,
    runner: new CloudReproRunner(),
    renderPng: () => new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
    now: () => new Date("2026-12-12T15:00:00.000Z"),
  });
}

describe("global multi-provider authentication", () => {
  test("PBKDF2 password hashing verifies correct passwords and rejects wrong ones", async () => {
    const h = await hashPassword("correct-horse-battery");
    expect(h.startsWith("pbkdf2$100000$")).toBe(true);
    expect(await verifyPassword("correct-horse-battery", h)).toBe(true);
    expect(await verifyPassword("wrong-password", h)).toBe(false);
  });

  test("/login renders all configured OAuth providers, email tabs, and passwordless agent card", async () => {
    const app = await makeApp();
    const res = await app.request("https://refuted.science/login?lang=es");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Continuar con Google");
    expect(html).toContain("Continuar con GitHub");
    expect(html).toContain("Continuar con X");
    expect(html).toContain("Continuar con ORCID");
    expect(html).toContain("Crear cuenta");
    expect(html).toContain("Entra sin contraseña");

    const reg = await app.request("https://refuted.science/login?mode=register&lang=es");
    const regHtml = await reg.text();
    expect(regHtml).toContain("México");
    expect(regHtml).toContain('action="/auth/register"');
  });

  test("register with email/password + country, then sign in by email and by @handle", async () => {
    const app = await makeApp();
    const fd = new URLSearchParams({
      display_name: "Ana López",
      handle: "analopez",
      email: "ana@example.org",
      password: "super-secure-password",
      country: "Mexico",
      affiliation: "UNAM",
    });
    const r1 = await app.request("https://refuted.science/auth/register", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: fd.toString(),
    });
    expect(r1.status).toBe(302);
    expect(r1.headers.get("location")).toBe("/u/analopez");
    expect(r1.headers.get("set-cookie")).toContain("nl_session=");

    // Duplicate email rejected
    const rDup = await app.request("https://refuted.science/auth/register", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: fd.toString(),
    });
    expect(rDup.status).toBe(302);
    expect(rDup.headers.get("location")).toContain("error=email_exists");

    // Sign in by email
    const rIn = await app.request("https://refuted.science/auth/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ identifier: "ANA@example.org", password: "super-secure-password" }).toString(),
    });
    expect(rIn.status).toBe(302);
    expect(rIn.headers.get("location")).toBe("/u/analopez");

    // Sign in by @handle
    const rHandle = await app.request("https://refuted.science/auth/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ identifier: "@analopez", password: "super-secure-password" }).toString(),
    });
    expect(rHandle.status).toBe(302);
    expect(rHandle.headers.get("location")).toBe("/u/analopez");

    // Wrong password rejected
    const rBad = await app.request("https://refuted.science/auth/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ identifier: "ana@example.org", password: "nope" }).toString(),
    });
    expect(rBad.status).toBe(302);
    expect(rBad.headers.get("location")).toContain("error=invalid_credentials");
  });

  test("Google and X OAuth endpoints redirect with state and PKCE", async () => {
    const app = await makeApp();
    const g = await app.request("https://refuted.science/auth/google?next=/device");
    expect(g.status).toBe(302);
    const gLoc = g.headers.get("location") ?? "";
    expect(gLoc).toContain("https://accounts.google.com/o/oauth2/v2/auth");
    expect(gLoc).toContain("scope=openid+email+profile");

    const x = await app.request("https://refuted.science/auth/x?next=/device");
    expect(x.status).toBe(302);
    const xLoc = x.headers.get("location") ?? "";
    expect(xLoc).toContain("https://twitter.com/i/oauth2/authorize");
    expect(xLoc).toContain("code_challenge_method=S256");
  });

  test("mergeUserInto transfers provider identities and reputation and deletes duplicate user", async () => {
    const db = openSqlite(":memory:");
    await bootDb(db);
    const ts = "2026-12-12T15:00:00.000Z";
    await db.run(
      "INSERT INTO users (id, handle, display_name, github, country, reputation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ["u_primary", "primary_u", "Primary User", "primgh", "Mexico", 12, ts, ts],
    );
    await db.run(
      "INSERT INTO users (id, handle, display_name, email, google_sub, reputation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ["u_dup", "dup_u", "Primary User", "prim@example.com", "g-sub-123", 3, ts, ts],
    );
    const ok = await mergeUserInto(db, "u_primary", "u_dup", new Date(ts));
    expect(ok).toBe(true);
    const merged = await db.get<{ github: string; google_sub: string; email: string; reputation: number }>("SELECT github, google_sub, email, reputation FROM users WHERE id = ?", ["u_primary"]);
    expect(merged?.github).toBe("primgh");
    expect(merged?.google_sub).toBe("g-sub-123");
    expect(merged?.email).toBe("prim@example.com");
    expect(merged?.reputation).toBe(15);
    const gone = await db.get<{ id: string }>("SELECT id FROM users WHERE id = ?", ["u_dup"]);
    expect(gone).toBeUndefined();
  });
});
