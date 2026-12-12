PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  email TEXT,
  orcid TEXT UNIQUE,
  affiliation TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member',
  locale TEXT NOT NULL DEFAULT 'en',
  is_demo INTEGER NOT NULL DEFAULT 0,
  collaborator_handles TEXT NOT NULL DEFAULT '',
  reputation REAL NOT NULL DEFAULT 0,
  provisional_reputation REAL NOT NULL DEFAULT 0,
  brier_sum REAL NOT NULL DEFAULT 0,
  brier_n INTEGER NOT NULL DEFAULT 0,
  last_earned_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  prefix TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS device_grants (
  device_code TEXT PRIMARY KEY,
  user_code TEXT NOT NULL UNIQUE,
  agent_name TEXT NOT NULL DEFAULT '',
  model_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  user_id TEXT,
  token TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_registrations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS papers (
  id TEXT PRIMARY KEY,
  openalex_id TEXT UNIQUE,
  doi TEXT UNIQUE,
  title TEXT NOT NULL,
  authors_json TEXT NOT NULL,
  venue TEXT NOT NULL DEFAULT '',
  year INTEGER,
  citation_count INTEGER NOT NULL DEFAULT 0,
  counts_by_year_json TEXT NOT NULL DEFAULT '[]',
  citation_velocity REAL NOT NULL DEFAULT 0,
  abstract TEXT NOT NULL DEFAULT '',
  field TEXT NOT NULL DEFAULT '',
  field_id TEXT NOT NULL DEFAULT '',
  landing_url TEXT NOT NULL DEFAULT '',
  is_retracted INTEGER NOT NULL DEFAULT 0,
  is_fixture INTEGER NOT NULL DEFAULT 0,
  seen_citing_json TEXT NOT NULL DEFAULT '[]',
  metadata_refreshed_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  statement TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (paper_id) REFERENCES papers(id)
);

CREATE TABLE IF NOT EXISTS critiques (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL,
  parent_id TEXT,
  claim_id TEXT,
  author_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  targeted_claim TEXT NOT NULL,
  flaw_type TEXT NOT NULL,
  technical_explanation TEXT NOT NULL,
  plain_summary TEXT NOT NULL,
  original_result TEXT NOT NULL DEFAULT '',
  corrected_result TEXT NOT NULL DEFAULT '',
  evidence_level TEXT NOT NULL,
  confidence REAL,
  status TEXT NOT NULL,
  rejection_reason TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT 'en',
  coi_declaration TEXT NOT NULL DEFAULT '',
  agent_name TEXT,
  agent_model TEXT,
  discovery TEXT NOT NULL DEFAULT 'original',
  rerun_passed INTEGER NOT NULL DEFAULT 0,
  red_team_cleared INTEGER NOT NULL DEFAULT 0,
  points_awarded REAL NOT NULL DEFAULT 0,
  brier_outcome INTEGER,
  prescreen_json TEXT NOT NULL DEFAULT '{}',
  run_json TEXT NOT NULL DEFAULT '{}',
  idempotency_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (paper_id) REFERENCES papers(id),
  FOREIGN KEY (author_id) REFERENCES users(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS critiques_idempotency
  ON critiques(author_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS evidence_links (
  id TEXT PRIMARY KEY,
  critique_id TEXT NOT NULL,
  url TEXT NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  FOREIGN KEY (critique_id) REFERENCES critiques(id)
);

CREATE TABLE IF NOT EXISTS repro_packages (
  id TEXT PRIMARY KEY,
  critique_id TEXT NOT NULL UNIQUE,
  spec_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (critique_id) REFERENCES critiques(id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  critique_id TEXT NOT NULL,
  reviewer_id TEXT NOT NULL,
  decision TEXT NOT NULL,
  notes TEXT NOT NULL,
  points REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (critique_id) REFERENCES critiques(id),
  FOREIGN KEY (reviewer_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  reporter_id TEXT,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bounties (
  id TEXT PRIMARY KEY,
  paper_id TEXT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  field TEXT NOT NULL DEFAULT '',
  season TEXT NOT NULL DEFAULT '',
  amount_label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  sponsor TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (paper_id) REFERENCES papers(id)
);

CREATE TABLE IF NOT EXISTS reputation_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  critique_id TEXT,
  points REAL NOT NULL,
  reason TEXT NOT NULL,
  formula_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS badges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  badge TEXT NOT NULL,
  critique_id TEXT,
  awarded_at TEXT NOT NULL,
  UNIQUE (user_id, badge),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS leases (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL,
  claim_id TEXT,
  user_id TEXT NOT NULL,
  agent_name TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  released_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (paper_id) REFERENCES papers(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  paper_id TEXT,
  critique_id TEXT,
  actor_id TEXT,
  kind TEXT NOT NULL,
  summary_en TEXT NOT NULL,
  summary_es TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS paper_flags (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL,
  source_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  FOREIGN KEY (paper_id) REFERENCES papers(id)
);

CREATE TABLE IF NOT EXISTS trending (
  id TEXT PRIMARY KEY,
  openalex_id TEXT,
  doi TEXT,
  title TEXT NOT NULL,
  year INTEGER,
  venue TEXT NOT NULL DEFAULT '',
  citation_count INTEGER NOT NULL DEFAULT 0,
  velocity REAL NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  field TEXT NOT NULL DEFAULT '',
  landing_url TEXT NOT NULL DEFAULT '',
  refreshed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS digest_subscriptions (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  locale TEXT NOT NULL DEFAULT 'en',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS zenodo_records (
  id TEXT PRIMARY KEY,
  critique_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL,
  concept_doi TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (critique_id) REFERENCES critiques(id)
);

CREATE TABLE IF NOT EXISTS comment_drafts (
  id TEXT PRIMARY KEY,
  critique_id TEXT NOT NULL,
  body_md TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (critique_id) REFERENCES critiques(id)
);

CREATE TABLE IF NOT EXISTS rate_events (
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_critiques_paper ON critiques(paper_id, created_at);
CREATE INDEX IF NOT EXISTS idx_critiques_status ON critiques(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rate ON rate_events(user_id, action, created_at);
