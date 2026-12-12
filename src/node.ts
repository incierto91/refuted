import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp, type Deps } from "./app";
import { brand } from "./brand";
import { bootDb } from "./boot";
import { openSqlite } from "./db/sqlite";
import { createCrossref, createOpenAlex } from "./lib/openalex";
import { CloudReproRunner, LocalReproRunner } from "./runner/runners";
import { renderPng } from "./share/raster-node";
import { ensureDemoUsers } from "./services/domain";
import path from "node:path";
import { mkdirSync } from "node:fs";

const dataDir = path.resolve("data");
mkdirSync(dataDir, { recursive: true });
const allowDev = process.env.ALLOW_DEV_LOGIN === "1";
const db = openSqlite(process.env.REFUTED_DB ?? path.join(dataDir, "refuted.db"));
await bootDb(db);
if (allowDev) await ensureDemoUsers(db, new Date());
const runnerName = process.env.REPRO_RUNNER ?? (allowDev ? "local" : "cloud");
const deps: Deps = {
  db,
  env: {
    sessionSecret: process.env.SESSION_SECRET || (allowDev ? "dev-only-change-me" : ""),
    allowDevLogin: allowDev,
    baseUrl: process.env.BASE_URL || brand.site,
    mailto: process.env.OPENALEX_MAILTO || "openalex@refuted.science",
    orcidClientId: process.env.ORCID_CLIENT_ID,
    orcidClientSecret: process.env.ORCID_CLIENT_SECRET,
    orcidRedirect: process.env.ORCID_REDIRECT_URI,
    orcidBase: process.env.ORCID_BASE,
    githubClientId: process.env.GITHUB_CLIENT_ID,
    githubClientSecret: process.env.GITHUB_CLIENT_SECRET,
    githubRedirect: process.env.GITHUB_REDIRECT_URI,
  },
  openalex: createOpenAlex({ mailto: process.env.OPENALEX_MAILTO || "openalex@refuted.science", apiKey: process.env.OPENALEX_API_KEY }),
  crossref: createCrossref({ mailto: process.env.OPENALEX_MAILTO || "openalex@refuted.science" }),
  runner: runnerName === "local" ? new LocalReproRunner() : new CloudReproRunner(),
  renderPng,
  now: () => new Date(),
};
if (!deps.env.sessionSecret) throw new Error("Set SESSION_SECRET before starting Refuted.");

const app = createApp(deps);
app.use("/styles.css", serveStatic({ path: "./public/styles.css" }));
app.use("/app.js", serveStatic({ path: "./public/app.js" }));
app.use("/favicon.svg", serveStatic({ path: "./public/favicon.svg" }));
app.use("/fonts/*", serveStatic({ root: "./public" }));

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`Refuted listening on http://127.0.0.1:${port}`);
});
