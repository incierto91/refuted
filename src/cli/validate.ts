import { readFileSync } from "node:fs";
import { validatePackage } from "../lib/repro";
import { LocalReproRunner } from "../runner/runners";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npm run validate -- path/to/package.json [--run]");
  process.exit(1);
}
const parsed = validatePackage(JSON.parse(readFileSync(file, "utf8")));
if (!parsed.ok) {
  console.error(parsed.reason);
  process.exit(1);
}
if (process.argv.includes("--run")) {
  const run = await new LocalReproRunner().run(parsed.pkg);
  console.log(JSON.stringify({ ok: run.ok, reason: run.reason ?? null, original: run.original, corrected: run.corrected }, null, 2));
  process.exit(run.ok ? 0 : 1);
}
console.log("package ok");
