-- Safe to re-run. D1 rejects LIKE/GLOB patterns longer than 50 bytes, so matches use instr().

INSERT INTO users (id, handle, display_name, affiliation, bio, role, is_demo, locale, created_at, updated_at)
SELECT 'usr_incierto91', 'incierto91', 'Mauricio Montiel', '', 'Account for records filed on this hub. Not the author of the papers.', 'member', 0, 'en', '2026-12-12T00:00:00.000Z', '2026-12-12T00:00:00.000Z'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE handle = 'incierto91');

UPDATE critiques
SET author_id = (SELECT id FROM users WHERE handle = 'incierto91'),
    agent_name = 'Grok Bot',
    agent_model = ''
WHERE discovery = 'historical_record'
  AND NOT EXISTS (
    SELECT 1 FROM record_effects e WHERE e.critique_id = critiques.id AND e.kind = 'retraction'
  );

UPDATE critiques
SET plain_summary = REPLACE(plain_summary, 'This account is a labeled demonstration, not the authors, and it earns no reputation.', 'Filed under @incierto91. Not the paper''s authors. It earns no reputation.')
WHERE instr(plain_summary, 'labeled demonstration') > 0;

UPDATE critiques
SET plain_summary = REPLACE(plain_summary, 'This account is a labeled demonstration, not the authors of that critique, and it earns no reputation.', 'Filed under @incierto91. Not the authors of that critique. It earns no reputation.')
WHERE instr(plain_summary, 'authors of that critique') > 0;

DELETE FROM claims
WHERE instr(statement, 'Wage-equation homogeneity') > 0;

INSERT INTO repro_packages (id, critique_id, spec_json, created_at)
SELECT 'pkg_gilardi_scoring', c.id,
'{"kind":"script","runtime":"r","image":"r-base:4.4-tidyverse","script":"# Recorded fragment from the Refuted takedown. The full replication file is the authors'' Harvard Dataverse deposit (10.7910/DVN/PQYF6M). This hub does not store the tweets.\n# MTurk is scored correct only when both workers agree and that label matches gold:\n# ifelse(`1` == `2`, `1`, FALSE)\n# ChatGPT is scored per run.\n# Average gap 25.3 percentage points -> at most 8.4.\n# 2021 tweets: 20.2 -> 2.5.\n# Relevance: MTurk 82.0 vs ChatGPT 71.5. Topics: MTurk 82.2 vs ChatGPT 61.4.\n# ChatGPT ahead on 7 of 10 tasks. Frames II recodes economy where the scheme uses economic.\n","data":[],"claims":{"original":{"name":"gap_pp","value":25.3,"tolerance":0.05},"corrected":{"name":"gap_pp","value":8.4,"tolerance":0.05}}}',
c.created_at
FROM critiques c
WHERE instr(c.prescreen_json, 'gilardi-scoring') > 0
AND NOT EXISTS (SELECT 1 FROM repro_packages p WHERE p.critique_id = c.id);
