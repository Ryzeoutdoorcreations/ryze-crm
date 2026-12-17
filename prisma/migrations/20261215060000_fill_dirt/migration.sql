-- Fill dirt by the ton (David 2026-12-15): a price book item the site drawing prices from sq ft × fill height → cubic yards
-- → tons (1.3 tons per cu yd, editable in Price book > Design tool). Priced per ton (unit Each) and ordered on purchase orders.
-- Safe to run again: skipped when the price book already has an item named "Fill dirt".
INSERT INTO "Product" ("id", "name", "description", "category", "unit", "price", "materialCost", "laborCost", "taxable", "active", "section", "drawing", "onPo", "poUnit", "poPer", "poOp", "poRounding", "updatedAt")
SELECT 'fill_dirt', 'Fill dirt', 'Clean fill dirt delivered and spread to fill planters and raised areas, priced per ton.', 'product', 'EACH',
  0, 0, 0, true, true, 'Landscape', '{"rule":"fill","tonsPerYd":1.3,"fillIn":12}'::jsonb, true, NULL, NULL, 'divide', 'up', NOW()
WHERE NOT EXISTS (SELECT 1 FROM "Product" WHERE "name" ILIKE 'fill dirt');
