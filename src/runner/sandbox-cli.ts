import path from "node:path";
import { openSqlite } from "../db/sqlite";
import { LocalReproRunner } from "./local";
import { settlePending } from "./sandbox";

const dbPath = process.env.REFUTED_DB ?? path.resolve("data/refuted.db");
const db = openSqlite(dbPath);
const settled = await settlePending(db, new LocalReproRunner(), new Date());
console.log(JSON.stringify({ db: dbPath, settled, note: "verified is never set here" }, null, 2));
