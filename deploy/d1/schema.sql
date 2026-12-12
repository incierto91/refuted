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

-- Author notices, share drafts, predictions, record effects, stress tests.

ALTER TABLE papers ADD COLUMN stress_test INTEGER NOT NULL DEFAULT 0;
ALTER TABLE papers ADD COLUMN policy_relevant INTEGER NOT NULL DEFAULT 0;
ALTER TABLE papers ADD COLUMN altmetric_score REAL NOT NULL DEFAULT 0;
ALTER TABLE papers ADD COLUMN attacks_survived INTEGER NOT NULL DEFAULT 0;

ALTER TABLE users ADD COLUMN github TEXT NOT NULL DEFAULT '';

ALTER TABLE bounties ADD COLUMN sponsor_kind TEXT NOT NULL DEFAULT 'institution';

CREATE TABLE IF NOT EXISTS author_notices (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL,
  critique_id TEXT NOT NULL,
  orcid TEXT,
  channel TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS share_drafts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  critique_id TEXT,
  kind TEXT NOT NULL,
  locale TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS predictions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  critique_id TEXT NOT NULL,
  probability REAL NOT NULL,
  outcome INTEGER,
  brier REAL,
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  UNIQUE (user_id, critique_id)
);

CREATE TABLE IF NOT EXISTS record_effects (
  id TEXT PRIMARY KEY,
  paper_id TEXT NOT NULL,
  critique_id TEXT,
  kind TEXT NOT NULL,
  source_url TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);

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

ALTER TABLE discoveries ADD COLUMN novelty TEXT NOT NULL DEFAULT 'unchecked';
ALTER TABLE discoveries ADD COLUMN prior_art_log TEXT NOT NULL DEFAULT '{}';
ALTER TABLE discoveries ADD COLUMN original_credit TEXT NOT NULL DEFAULT '';
ALTER TABLE discoveries ADD COLUMN prior_url TEXT NOT NULL DEFAULT '';
ALTER TABLE discovery_attacks ADD COLUMN attack_type TEXT NOT NULL DEFAULT 'refutation';

CREATE TABLE IF NOT EXISTS catalog_works (
  openalex_id TEXT PRIMARY KEY,
  doi TEXT,
  title TEXT NOT NULL,
  year INTEGER,
  language TEXT NOT NULL DEFAULT '',
  journal TEXT NOT NULL DEFAULT '',
  domain_name TEXT NOT NULL DEFAULT '',
  field_name TEXT NOT NULL DEFAULT '',
  field_id TEXT NOT NULL DEFAULT '',
  subfield TEXT NOT NULL DEFAULT '',
  topic_name TEXT NOT NULL DEFAULT '',
  topic_id TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  institution TEXT NOT NULL DEFAULT '',
  citation_count INTEGER NOT NULL DEFAULT 0,
  is_oa INTEGER NOT NULL DEFAULT 0,
  oa_status TEXT NOT NULL DEFAULT '',
  oa_url TEXT NOT NULL DEFAULT '',
  repro_json TEXT NOT NULL DEFAULT '[]',
  scrutiny TEXT NOT NULL DEFAULT 'untouched',
  attacks_survived INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_catalog_field ON catalog_works(field_id, citation_count DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_doi ON catalog_works(doi);
CREATE INDEX IF NOT EXISTS idx_catalog_scrutiny ON catalog_works(field_id, scrutiny);

CREATE TABLE IF NOT EXISTS catalog_sync (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  note TEXT NOT NULL,
  works_seen INTEGER NOT NULL,
  finished_at TEXT NOT NULL
);
