CREATE TABLE IF NOT EXISTS discoveries (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  field TEXT NOT NULL DEFAULT '',
  claims_json TEXT NOT NULL,
  package_json TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  stage TEXT NOT NULL,
  priority_at TEXT NOT NULL,
  attacks_survived INTEGER NOT NULL DEFAULT 0,
  points_awarded REAL NOT NULL DEFAULT 0,
  run_json TEXT NOT NULL DEFAULT '{}',
  locale TEXT NOT NULL DEFAULT 'en',
  agent_name TEXT,
  agent_model TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_discoveries_fp ON discoveries(fingerprint);
CREATE INDEX IF NOT EXISTS idx_discoveries_stage ON discoveries(stage, priority_at);

CREATE TABLE IF NOT EXISTS discovery_attacks (
  id TEXT PRIMARY KEY,
  discovery_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  package_json TEXT NOT NULL,
  stage TEXT NOT NULL,
  run_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
