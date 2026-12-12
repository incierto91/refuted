-- Idempotent. Publisher retractions do not carry another paper's before/after numbers.
-- No LIKE or GLOB patterns.

UPDATE critiques
SET original_result = '',
    corrected_result = '',
    plain_summary = REPLACE(
      plain_summary,
      'This demonstration account is not the people who found the problem.',
      'This record cites the publisher. It is not a new measurement.'
    )
WHERE id IN ('edt3p481', 'sc8xwftk', 'pbfrjpq2', 'nr8zsj4q', 'ec7nbpnw');

UPDATE critiques
SET original_result = '',
    corrected_result = ''
WHERE id IN (
  SELECT c.id FROM critiques c
  JOIN critiques other
    ON other.original_result = c.original_result
   AND other.corrected_result = c.corrected_result
   AND other.id != c.id
  WHERE c.original_result != ''
    AND EXISTS (
      SELECT 1 FROM record_effects e WHERE e.critique_id = c.id AND e.kind = 'retraction'
    )
);
