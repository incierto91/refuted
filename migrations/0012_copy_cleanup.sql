-- Idempotent. original_result and corrected_result are NOT NULL, so cleared retractions store ''.
-- No LIKE or GLOB patterns.

UPDATE bounties
SET sponsor = 'Refuted'
WHERE id = 'mcysky9t' AND sponsor = 'Refuted demonstration';

UPDATE comment_drafts
SET body_md = REPLACE(body_md, 'demonstration account', 'record')
WHERE instr(body_md, 'demonstration account') > 0
  AND instr(body_md, 'Gilardi') > 0;

UPDATE critiques
SET plain_summary = REPLACE(plain_summary, 'This demonstration account is not Gilardi, Alizadeh, or Kubli.', 'This record cites the published comparison. It is not written by Gilardi, Alizadeh, or Kubli.'),
    technical_explanation = REPLACE(technical_explanation, 'This demonstration account is not Gilardi, Alizadeh, or Kubli.', 'This record cites the published comparison. It is not written by Gilardi, Alizadeh, or Kubli.')
WHERE id = 'jakvxq0d'
  AND (instr(plain_summary, 'demonstration account') > 0 OR instr(technical_explanation, 'demonstration account') > 0);
