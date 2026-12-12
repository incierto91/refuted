import { createApp, type Deps } from "./app";
import { applyMigrations } from "./db/apply-migrations";
import { openD1, type D1Like } from "./db/d1";
import { brand, canonicalHostRedirect } from "./brand";
import { createCrossref, createOpenAlex } from "./lib/openalex";
import { CloudReproRunner } from "./runner/cloud";
import { runDaily, ensureDemoUsers } from "./services/domain";
import { MIGRATION_0007_SQL } from "./db/migration-0007";
import { MIGRATION_0008_SQL } from "./db/migration-0008";
import { MIGRATION_0009_SQL } from "./db/migration-0009";
import { MIGRATION_0010_SQL } from "./db/migration-0010";
import { MIGRATION_0011_SQL } from "./db/migration-0011";
import { MIGRATION_0012_SQL } from "./db/migration-0012";
import { MIGRATION_0013_SQL } from "./db/migration-0013";
import { ensureResvg, renderSvgPng } from "./share/raster-worker";
import wasm from "@resvg/resvg-wasm/index_bg.wasm";
import { WORKER_MIGRATIONS } from "./worker-migrations";

const MIGRATIONS = [
  ...WORKER_MIGRATIONS,
  { version: "0007", sql: MIGRATION_0007_SQL },
  { version: "0008", sql: MIGRATION_0008_SQL },
  { version: "0009", sql: MIGRATION_0009_SQL },
  { version: "0010", sql: MIGRATION_0010_SQL },
  { version: "0011", sql: MIGRATION_0011_SQL },
  { version: "0012", sql: MIGRATION_0012_SQL },
  { version: "0013", sql: MIGRATION_0013_SQL },
];

type Env = {
  DB: D1Like;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  SESSION_SECRET?: string;
  OPENALEX_MAILTO?: string;
  OPENALEX_API_KEY?: string;
  BASE_URL?: string;
  ORCID_CLIENT_ID?: string;
  ORCID_CLIENT_SECRET?: string;
  ORCID_REDIRECT_URI?: string;
  ORCID_BASE?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  GITHUB_REDIRECT_URI?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  X_CLIENT_ID?: string;
  X_CLIENT_SECRET?: string;
  X_REDIRECT_URI?: string;
  GITHUB_DISPATCH_TOKEN?: string;
  GITHUB_DISPATCH_REPO?: string;
  ALLOW_DEV_LOGIN?: string;
};

let ready: Promise<void> | null = null;

function contentTypeFor(pathname: string): string | null {
  const ext = pathname.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "css": return "text/css; charset=utf-8";
    case "js": return "text/javascript; charset=utf-8";
    case "svg": return "image/svg+xml";
    case "ttf": return "font/ttf";
    case "woff2": return "font/woff2";
    case "png": return "image/png";
    case "json": return "application/json; charset=utf-8";
    default: return null;
  }
}

function typedAsset(asset: Response, pathname: string): Response {
  const headers = new Headers(asset.headers);
  const type = contentTypeFor(pathname);
  if (type) headers.set("content-type", type);
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
  headers.set("X-Frame-Options", "DENY");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return new Response(asset.body, { status: asset.status, headers });
}

const FONT_FILES = [
  "SourceSerif4-Regular.ttf",
  "SourceSerif4-Bold.ttf",
  "SourceSerif4-It.ttf",
  "SourceSans3-Regular.ttf",
  "SourceSans3-Semibold.ttf",
];

let fontCache: Promise<Uint8Array[]> | null = null;

function fontBuffers(assets: Env["ASSETS"]): Promise<Uint8Array[]> {
  if (!fontCache) {
    fontCache = Promise.all(FONT_FILES.map(async (name) => {
      const response = await assets.fetch(new Request(`https://refuted.science/fonts/${name}`));
      if (!response.ok) throw new Error(`font ${name} missing`);
      return new Uint8Array(await response.arrayBuffer());
    })).catch((error) => {
      fontCache = null;
      throw error;
    });
  }
  return fontCache;
}

function deps(env: Env): Deps {
  const mailto = env.OPENALEX_MAILTO || "openalex@refuted.science";
  return {
    db: openD1(env.DB),
    env: {
      sessionSecret: env.SESSION_SECRET || "",
      allowDevLogin: env.ALLOW_DEV_LOGIN === "1",
      baseUrl: env.BASE_URL || brand.site,
      mailto,
      orcidClientId: env.ORCID_CLIENT_ID,
      orcidClientSecret: env.ORCID_CLIENT_SECRET,
      orcidRedirect: env.ORCID_REDIRECT_URI,
      orcidBase: env.ORCID_BASE,
      githubClientId: env.GITHUB_CLIENT_ID,
      githubClientSecret: env.GITHUB_CLIENT_SECRET,
      githubRedirect: env.GITHUB_REDIRECT_URI,
      googleClientId: env.GOOGLE_CLIENT_ID,
      googleClientSecret: env.GOOGLE_CLIENT_SECRET,
      googleRedirect: env.GOOGLE_REDIRECT_URI,
      xClientId: env.X_CLIENT_ID,
      xClientSecret: env.X_CLIENT_SECRET,
      xRedirect: env.X_REDIRECT_URI,
      githubDispatchToken: env.GITHUB_DISPATCH_TOKEN,
      githubDispatchRepo: env.GITHUB_DISPATCH_REPO || "incierto91/refuted",
    },
    openalex: createOpenAlex({ mailto, apiKey: env.OPENALEX_API_KEY }),
    crossref: createCrossref({ mailto }),
    runner: new CloudReproRunner(),
    imageContentType: "image/png",
    renderPng: async (svg) => {
      await ensureResvg(wasm);
      return renderSvgPng(svg, await fontBuffers(env.ASSETS));
    },
    now: () => new Date(),
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const redirected = canonicalHostRedirect(request.url);
    if (redirected) return Response.redirect(redirected, 301);
    if (!env.SESSION_SECRET) return new Response("SESSION_SECRET is not set", { status: 500 });
    const built = deps(env);
    if (!ready) {
      ready = applyMigrations(built.db, MIGRATIONS)
        .then(() => (env.ALLOW_DEV_LOGIN === "1" ? ensureDemoUsers(built.db, new Date()) : undefined))
        .catch((error) => {
          ready = null;
          throw error;
        });
    }
    await ready;
    const app = createApp(built);
    const response = await app.fetch(request);
    const url = new URL(request.url);
    if (response.status === 404 && request.method === "GET" && url.pathname.includes(".")) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return typedAsset(asset, url.pathname);
    }
    return response;
  },
  async scheduled(_event: unknown, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }) {
    const built = deps(env);
    ctx.waitUntil(
      (async () => {
        await applyMigrations(built.db, MIGRATIONS);
        await runDaily(built.db, { openalex: built.openalex, crossref: built.crossref }, [...brand.watchFields], new Date());
      })(),
    );
  },
};
