import type { Db } from "./index";
import { migrate } from "./index";

export type MigrationSource = { version: string; sql: string };

export async function applyMigrations(db: Db, files: MigrationSource[], now = new Date()): Promise<void> {
  const nowIso = now.toISOString();
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const stamped = await db.get<{ version: string }>("SELECT version FROM schema_migrations LIMIT 1");
  let usersReady = false;
  try {
    await db.get("SELECT id FROM users LIMIT 1");
    usersReady = true;
  } catch {
    usersReady = false;
  }
  if (!stamped && usersReady) {
    for (const file of files) {
      if (file.version >= "0007") continue;
      await db.run("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", [file.version, nowIso]);
    }
  }
  for (const file of files) {
    await migrate(db, file.sql, file.version, nowIso);
  }
}
