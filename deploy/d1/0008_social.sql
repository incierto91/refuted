-- Idempotent social graph. Counts in these tables never change reputation.

CREATE TABLE IF NOT EXISTS follows (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  critique_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  href TEXT NOT NULL DEFAULT '/',
  read_at TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO users (id, handle, display_name, affiliation, bio, role, is_demo, github, locale, created_at, updated_at)
SELECT 'usr_incierto91', 'incierto91', 'Mauricio Montiel', '', 'Financial engineer. Records filed on this hub. X @incierto91.', 'member', 0, 'incierto91', 'en', '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE handle = 'incierto91');

UPDATE users
SET github = 'incierto91',
    display_name = 'Mauricio Montiel',
    bio = 'Financial engineer. Records filed on this hub. X @incierto91.',
    is_demo = 0
WHERE handle = 'incierto91';
