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
