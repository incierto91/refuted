import type { Db, SqlParam } from "./index";

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T>(): Promise<{ results?: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
};

export type D1Like = {
  prepare(sql: string): D1Statement;
  exec(sql: string): Promise<unknown>;
};

/** D1's exec rejects a script that starts with PRAGMA. Run one statement at a time. */
export function sqlStatements(sql: string): string[] {
  const out: string[] = [];
  let buf = "";
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (quote) {
      buf += ch;
      if (ch === quote) {
        if (sql[i + 1] === quote) {
          buf += sql[i + 1];
          i += 1;
        } else quote = null;
      }
      continue;
    }
    if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i += 1;
      buf += "\n";
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === ";") {
      const statement = buf.trim();
      if (statement && !/^PRAGMA\b/i.test(statement)) out.push(statement);
      buf = "";
      continue;
    }
    buf += ch;
  }
  const tail = buf.trim();
  if (tail && !/^PRAGMA\b/i.test(tail)) out.push(tail);
  return out;
}

export function openD1(d1: D1Like): Db {
  return {
    async exec(sql: string) {
      for (const statement of sqlStatements(sql)) {
        await d1.prepare(statement).run();
      }
    },
    async all<T>(sql: string, params: SqlParam[] = []) {
      const statement = params.length ? d1.prepare(sql).bind(...params) : d1.prepare(sql);
      const result = await statement.all<T>();
      return result.results ?? [];
    },
    async get<T>(sql: string, params: SqlParam[] = []) {
      const statement = params.length ? d1.prepare(sql).bind(...params) : d1.prepare(sql);
      const row = await statement.first<T>();
      return row ?? undefined;
    },
    async run(sql: string, params: SqlParam[] = []) {
      const statement = params.length ? d1.prepare(sql).bind(...params) : d1.prepare(sql);
      await statement.run();
    },
  };
}
