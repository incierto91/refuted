import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Db } from "./db/index";
import { applyMigrations } from "./db/apply-migrations";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function bootDb(db: Db, now = new Date()): Promise<void> {
  const files = ["0001_init.sql", "0002_scale.sql", "0003_product.sql", "0004_discoveries.sql", "0005_novelty.sql", "0006_catalog.sql", "0007_attribution.sql", "0008_social.sql", "0009_audit.sql", "0010_operator_records.sql", "0011_retraction_numbers.sql", "0012_copy_cleanup.sql", "0013_global_auth.sql"].map((file) => ({
    version: file.slice(0, 4),
    sql: readFileSync(path.join(root, "migrations", file), "utf8"),
  }));
  await applyMigrations(db, files, now);
}

export const repoRoot = root;
