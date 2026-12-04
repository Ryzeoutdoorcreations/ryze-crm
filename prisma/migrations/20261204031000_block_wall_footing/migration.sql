-- Block wall footing (David 2026-12-03): $10 per linear ft of wall, on Easton / Weston block walls.
UPDATE "Product"
SET "drawing" = "drawing" || '{"footPrice":10}'::jsonb
WHERE "drawing" ->> 'rule' = 'blocks'
  AND NOT ("drawing" ? 'footPrice');
