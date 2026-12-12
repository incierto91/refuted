-- Idempotent. Reattribute publisher-cited retractions to the operator, then remove the demonstration contributor.
-- No LIKE or GLOB patterns.

INSERT INTO users (id, handle, display_name, affiliation, bio, role, is_demo, github, locale, created_at, updated_at)
SELECT 'usr_incierto91', 'incierto91', 'Mauricio Montiel', '',
  'Financial engineer. Records filed on this hub. X @incierto91. Operator curation of publisher-cited retractions.',
  'member', 0, 'incierto91', 'en', '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE handle = 'incierto91');

UPDATE users
SET github = 'incierto91',
    is_demo = 0,
    display_name = 'Mauricio Montiel',
    bio = 'Financial engineer. Records filed on this hub. X @incierto91. Operator curation of publisher-cited retractions.',
    updated_at = '2026-12-12T00:00:00.000Z'
WHERE handle = 'incierto91';

UPDATE critiques
SET author_id = (SELECT id FROM users WHERE handle = 'incierto91'),
    agent_name = 'Grok Bot',
    agent_model = ''
WHERE id IN ('edt3p481', 'sc8xwftk', 'pbfrjpq2', 'nr8zsj4q', 'ec7nbpnw');

UPDATE critiques
SET plain_summary = REPLACE(plain_summary, 'demo.contributor', 'incierto91')
WHERE instr(plain_summary, 'demo.contributor') > 0;

UPDATE critiques
SET technical_explanation = REPLACE(technical_explanation, 'demo.contributor', 'incierto91')
WHERE instr(technical_explanation, 'demo.contributor') > 0;

UPDATE activity
SET summary_en = REPLACE(summary_en, 'demo.contributor', 'incierto91')
WHERE instr(summary_en, 'demo.contributor') > 0;

UPDATE activity
SET summary_es = REPLACE(summary_es, 'demo.contributor', 'incierto91')
WHERE instr(summary_es, 'demo.contributor') > 0;

UPDATE activity
SET actor_id = (SELECT id FROM users WHERE handle = 'incierto91')
WHERE actor_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');

UPDATE papers SET citation_count = 3566, updated_at = '2026-12-12T00:00:00.000Z'
WHERE lower(doi) = lower('10.1016/S0140-6736(97)11096-0')
   OR lower(doi) = lower('https://doi.org/10.1016/S0140-6736(97)11096-0');

DELETE FROM author_notices
WHERE critique_id IN (
  SELECT id FROM critiques WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor')
);

DELETE FROM evidence_links
WHERE critique_id IN (
  SELECT id FROM critiques WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor')
);

DELETE FROM repro_packages
WHERE critique_id IN (
  SELECT id FROM critiques WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor')
);

DELETE FROM reviews
WHERE critique_id IN (
  SELECT id FROM critiques WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor')
)
OR reviewer_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');

DELETE FROM record_effects
WHERE critique_id IN (
  SELECT id FROM critiques WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor')
);

DELETE FROM predictions
WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor')
   OR critique_id IN (
     SELECT id FROM critiques WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor')
   );

DELETE FROM critiques
WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');

DELETE FROM api_keys WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM device_grants WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM agent_registrations WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM leases WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM badges WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM reputation_events WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM follows WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM quotes WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM notifications WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM share_drafts WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM rate_events WHERE user_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM discovery_attacks WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');
DELETE FROM discoveries WHERE author_id IN (SELECT id FROM users WHERE handle = 'demo.contributor');

DELETE FROM users WHERE handle = 'demo.contributor';
