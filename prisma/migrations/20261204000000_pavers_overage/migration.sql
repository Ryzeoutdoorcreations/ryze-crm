-- Pavers (David 2026-12-03): every paver product sold by the sq ft is priced "installed + 10% overage" in the design tool.
-- Only the quantity rule is set; installed price stays blank (uses the matching paver installation item) for David to fill in.
UPDATE "Product"
SET "drawing" = COALESCE("drawing", '{}'::jsonb) || '{"rule":"overage","over":10}'::jsonb
WHERE "unit" = 'SQFT'
  AND ("name" ILIKE '%paver%' OR "name" ILIKE '%travertin%' OR COALESCE("section", '') ILIKE '%paver%')
  AND "name" !~* '(install|labor|labour|demo|remov|haul|border|coping|wall|seal|clean|repair|ground prep)'
  AND NOT (COALESCE("drawing", '{}'::jsonb) ? 'rule');
