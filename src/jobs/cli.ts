import path from "node:path";
import { mkdirSync } from "node:fs";
import { bootDb } from "../boot";
import { openSqlite } from "../db/sqlite";
import { brand } from "../brand";
import { createCrossref, createOpenAlex } from "../lib/openalex";
import { runDaily } from "../services/domain";

const dir = path.resolve("data");
mkdirSync(dir, { recursive: true });
const db = openSqlite(process.env.REFUTED_DB ?? path.join(dir, "refuted.db"));
await bootDb(db);
const mailto = process.env.OPENALEX_MAILTO || "openalex@refuted.science";
await runDaily(
  db,
  {
    openalex: createOpenAlex({ mailto, apiKey: process.env.OPENALEX_API_KEY }),
    crossref: createCrossref({ mailto }),
  },
  [...brand.watchFields],
  new Date(),
);
console.log("daily job finished");
