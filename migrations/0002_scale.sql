-- Scale path for many agents and many fields. Safe to apply once.

ALTER TABLE papers ADD COLUMN topic_id TEXT NOT NULL DEFAULT '';
ALTER TABLE papers ADD COLUMN topic_name TEXT NOT NULL DEFAULT '';
ALTER TABLE papers ADD COLUMN subfield TEXT NOT NULL DEFAULT '';
ALTER TABLE papers ADD COLUMN oa_url TEXT NOT NULL DEFAULT '';
ALTER TABLE papers ADD COLUMN shard INTEGER NOT NULL DEFAULT 0;

ALTER TABLE users ADD COLUMN country TEXT NOT NULL DEFAULT '';

ALTER TABLE critiques ADD COLUMN fingerprint TEXT NOT NULL DEFAULT '';
ALTER TABLE critiques ADD COLUMN human_review_required INTEGER NOT NULL DEFAULT 1;
ALTER TABLE critiques ADD COLUMN cache_hit INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL UNIQUE,
  shard INTEGER NOT NULL,
  impact REAL NOT NULL,
  tractability REAL NOT NULL,
  data_availability REAL NOT NULL,
  priority REAL NOT NULL,
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tasks_queue ON tasks(shard, status, priority DESC);

CREATE TABLE IF NOT EXISTS reproduced_cache (
  cache_key TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL,
  original_value REAL NOT NULL,
  corrected_value REAL,
  script_hash TEXT NOT NULL,
  run_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS graph_edges (
  id TEXT PRIMARY KEY,
  src_openalex TEXT,
  src_paper_id TEXT,
  dst_openalex TEXT,
  dst_paper_id TEXT,
  kind TEXT NOT NULL,
  critique_id TEXT,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_graph_dst ON graph_edges(dst_paper_id, kind);
CREATE INDEX IF NOT EXISTS idx_crit_fp ON critiques(fingerprint);

CREATE TABLE IF NOT EXISTS verdicts (
  id TEXT PRIMARY KEY,
  critique_id TEXT NOT NULL,
  paper_id TEXT NOT NULL,
  claim_id TEXT,
  outcome TEXT NOT NULL,
  citations_affected INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stakes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  critique_id TEXT NOT NULL,
  points REAL NOT NULL,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS anomaly_flags (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL
);
