-- Block walls (David 2026-12-03): Easton / Weston stone blocks are 12" long x 4" tall x 8" deep. The design tool prices them
-- by the block: blocks = wall length x layers (+5% waste), labor per block laid (= per linear ft per layer), footing per ft.
-- In-town costs from David: $3.17 per block, $2.50 per block installed.
UPDATE "Product"
SET "unit" = 'EACH',
    "materialCost" = 3.17,
    "laborCost" = 0,
    "drawing" = COALESCE("drawing", '{}'::jsonb) || '{"rule":"blocks","blockL":12,"blockH":4,"waste":5,"as":"wall"}'::jsonb
WHERE ("name" ILIKE '%easton%' OR "name" ILIKE '%weston%')
  AND "name" !~* '(install|labor|labour|demo|remov|haul)';

-- The wall installation item is the labor per block laid
UPDATE "Product"
SET "materialCost" = 0,
    "laborCost" = 2.50
WHERE "name" ILIKE '%wall%'
  AND "name" ~* '(install|labor|labour)'
  AND "name" !~* '(remov|demo|haul|pergola|privacy|tv|bbq|kitchen|stucco)';
