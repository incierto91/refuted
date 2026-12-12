import { D1HttpDb } from "./d1-http";
import { DockerReproRunner } from "./docker";
import { settlePending } from "./sandbox";
import { autoPromoteExpiredRedTeam } from "../services/domain";

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? "280c1842b6b083371462e84c76de5a82";
const databaseId = process.env.CLOUDFLARE_D1_ID ?? "d8a3fb8a-c3d4-4407-9c20-15468c26545d";
const apiToken = process.env.CLOUDFLARE_API_TOKEN;

if (!apiToken) {
  console.error("CLOUDFLARE_API_TOKEN is required.");
  process.exit(1);
}

const db = new D1HttpDb({ accountId, databaseId, apiToken });
const runner = new DockerReproRunner();
const now = new Date();
const settled = await settlePending(db, runner, now);
const promoted = await autoPromoteExpiredRedTeam(db, now, 336);
console.log(JSON.stringify({ ok: true, runner: runner.name, settledCount: settled.length, settled, autoPromotedCount: promoted.length, promoted }, null, 2));
