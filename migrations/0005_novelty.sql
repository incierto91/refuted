ALTER TABLE discoveries ADD COLUMN novelty TEXT NOT NULL DEFAULT 'unchecked';
ALTER TABLE discoveries ADD COLUMN prior_art_log TEXT NOT NULL DEFAULT '{}';
ALTER TABLE discoveries ADD COLUMN original_credit TEXT NOT NULL DEFAULT '';
ALTER TABLE discoveries ADD COLUMN prior_url TEXT NOT NULL DEFAULT '';
ALTER TABLE discovery_attacks ADD COLUMN attack_type TEXT NOT NULL DEFAULT 'refutation';
