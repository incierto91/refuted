import { DatabaseSync } from "node:sqlite";
import type { Db, SqlParam } from "./index";

export function openSqlite(path: string): Db {
  const database = new DatabaseSync(path);
  database.exec("PRAGMA foreign_keys = ON");
  if (path !== ":memory:") database.exec("PRAGMA journal_mode = WAL");
  return {
    async exec(sql: string) {
      database.exec(sql);
    },
    async all<T>(sql: string, params: SqlParam[] = []) {
      return database.prepare(sql).all(...params) as T[];
    },
    async get<T>(sql: string, params: SqlParam[] = []) {
      return database.prepare(sql).get(...params) as T | undefined;
    },
    async run(sql: string, params: SqlParam[] = []) {
      database.prepare(sql).run(...params);
    },
  };
}
