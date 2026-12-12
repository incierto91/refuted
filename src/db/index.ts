export type SqlParam = string | number | null;

export interface Db {
  exec(sql: string): Promise<void>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  get<T>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
}

export async function migrate(db: Db, sql: string, version: string, nowIso: string): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const existing = await db.get<{ version: string }>("SELECT version FROM schema_migrations WHERE version = ?", [version]);
  if (existing) return;
  try {
    await db.exec(sql);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/duplicate column name|already exists/i.test(message)) throw error;
  }
  await db.run("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", [version, nowIso]);
}
