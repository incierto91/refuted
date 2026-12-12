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
