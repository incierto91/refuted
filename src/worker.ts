import { createApp, type Deps } from "./app";
import { applyMigrations } from "./db/apply-migrations";
import { openD1, type D1Like } from "./db/d1";
import { brand, canonicalHostRedirect } from "./brand";
import { createCrossref, createOpenAlex } from "./lib/openalex";
import { CloudReproRunner } from "./runner/cloud";
import { runDaily, ensureDemoUsers } from "./services/domain";
import { MIGRATION_0007_SQL } from "./db/migration-0007";
import { WORKER_MIGRATIONS } from "./worker-migrations";

const MIGRATIONS = [...WORKER_MIGRATIONS, { version: "0007", sql: MIGRATION_0007_SQL }];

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
  ALLOW_DEV_LOGIN?: string;
};

let ready: Promise<void> | null = null;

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
    },
    openalex: createOpenAlex({ mailto, apiKey: env.OPENALEX_API_KEY }),
    crossref: createCrossref({ mailto }),
    runner: new CloudReproRunner(),
    imageContentType: "image/svg+xml",
    renderPng: async (svg) => new TextEncoder().encode(svg),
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
        .then(() => ensureDemoUsers(built.db, new Date()))
        .catch((error) => {
          ready = null;
          throw error;
        });
    }
    await ready;
    const app = createApp(built);
    const response = await app.fetch(request);
    if (response.status === 404 && request.method === "GET" && new URL(request.url).pathname.includes(".")) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status !== 404) return asset;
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
