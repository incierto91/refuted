-- Idempotent. Safe on a database that already has schema, seed, and 0007.
-- Citation counts below are OpenAlex cited_by_count read on 2026-12-12. Matches use instr().

UPDATE repro_packages
SET spec_json = REPLACE(spec_json, 'Refuted takedown', 'recorded literature')
WHERE instr(spec_json, 'takedown') > 0;

DELETE FROM critiques
WHERE kind = 'author_reply'
  AND author_id IN (SELECT id FROM users WHERE is_demo = 1);

UPDATE papers SET citation_count = 4045, updated_at = '2026-12-12T00:00:00.000Z'
WHERE doi = '10.1037/0022-3514.71.2.230' AND citation_count = 0;

UPDATE papers SET citation_count = 3566, updated_at = '2026-12-12T00:00:00.000Z'
WHERE lower(doi) = '10.1016/s0140-6736(97)11096-0' AND citation_count = 0;

UPDATE papers SET citation_count = 2939, updated_at = '2026-12-12T00:00:00.000Z'
WHERE lower(doi) = '10.1111/j.1468-0262.2004.00539.x' AND citation_count = 0;

CREATE TABLE IF NOT EXISTS challenge_specs (
  paper_id TEXT PRIMARY KEY,
  dataset_url TEXT,
  dataset_sha256 TEXT,
  claim TEXT NOT NULL,
  original_name TEXT NOT NULL,
  original_value REAL NOT NULL,
  original_se REAL
);

INSERT INTO challenge_specs (paper_id, dataset_url, dataset_sha256, claim, original_name, original_value, original_se)
SELECT p.id, NULL, NULL,
  'The published test of whether the quit reduction differs for women has p = 0.113.',
  'women_interaction_p', 0.113, NULL
FROM papers p WHERE p.doi = '10.1038/s41586-024-07500-2'
AND NOT EXISTS (SELECT 1 FROM challenge_specs s WHERE s.paper_id = p.id);

INSERT INTO challenge_specs (paper_id, dataset_url, dataset_sha256, claim, original_name, original_value, original_se)
SELECT p.id, NULL, NULL,
  'The published novelty effect, with the authors'' original clustering, has p = 0.021.',
  'novelty_p', 0.021, NULL
FROM papers p WHERE p.doi = '10.1126/sciadv.adn5290'
AND NOT EXISTS (SELECT 1 FROM challenge_specs s WHERE s.paper_id = p.id);

INSERT INTO challenge_specs (paper_id, dataset_url, dataset_sha256, claim, original_name, original_value, original_se)
SELECT p.id, NULL, NULL,
  'The published natural-rate effect is -1.31.',
  'natural_rate_effect', -1.31, NULL
FROM papers p WHERE p.doi = '10.1162/rest_a_01042'
AND NOT EXISTS (SELECT 1 FROM challenge_specs s WHERE s.paper_id = p.id);

INSERT INTO challenge_specs (paper_id, dataset_url, dataset_sha256, claim, original_name, original_value, original_se)
SELECT p.id, 'https://doi.org/10.3886/E195423V1', NULL,
  'In the final AEJ wage equation the coefficients sum to 0.7709.',
  'wage_equation_sum', 0.7709, NULL
FROM papers p WHERE p.doi = '10.1257/mac.20230195'
AND NOT EXISTS (SELECT 1 FROM challenge_specs s WHERE s.paper_id = p.id);

INSERT INTO claims (id, paper_id, position, statement, created_at)
SELECT 'clm_bloom_p', p.id, 1, 'The published test of whether the quit reduction differs for women has p = 0.113.', '2026-12-12T00:00:00.000Z'
FROM papers p WHERE p.doi = '10.1038/s41586-024-07500-2'
AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.paper_id = p.id AND instr(c.statement, 'p = 0.113') > 0);

INSERT INTO claims (id, paper_id, position, statement, created_at)
SELECT 'clm_doshi_p', p.id, 1, 'The published novelty effect, with the authors'' original clustering, has p = 0.021.', '2026-12-12T00:00:00.000Z'
FROM papers p WHERE p.doi = '10.1126/sciadv.adn5290'
AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.paper_id = p.id AND instr(c.statement, 'p = 0.021') > 0);

INSERT INTO claims (id, paper_id, position, statement, created_at)
SELECT 'clm_jorda', p.id, 1, 'The published natural-rate effect is -1.31.', '2026-12-12T00:00:00.000Z'
FROM papers p WHERE p.doi = '10.1162/rest_a_01042'
AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.paper_id = p.id AND instr(c.statement, '-1.31') > 0);

INSERT INTO claims (id, paper_id, position, statement, created_at)
SELECT 'clm_bernanke_sum', p.id, 1, 'In the final AEJ wage equation the coefficients sum to 0.7709.', '2026-12-12T00:00:00.000Z'
FROM papers p WHERE p.doi = '10.1257/mac.20230195'
AND NOT EXISTS (SELECT 1 FROM claims c WHERE c.paper_id = p.id AND instr(c.statement, '0.7709') > 0);
