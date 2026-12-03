-- Pergola designer: Ryze's real colors (David, 2026-12-03) replace the starter lists.
-- Only removes saved lists that are still exactly the old starter lists, so the new defaults show. Edited lists are kept.
DELETE FROM "Setting" WHERE "key" IN ('pergola.postColors', 'pergola.rafterColors') AND "value" = to_jsonb('White | #f4f4f1
Almond | #e8dcc4
Desert Sand | #c9b18c
Adobe | #a8714f
Bronze | #5a4636
Charcoal | #3a3c3f
Black | #1b1b1c'::text);
DELETE FROM "Setting" WHERE "key" = 'pergola.ceilingColors' AND "value" = to_jsonb('White | #f4f4f1
Almond | #e8dcc4
Desert Sand | #c9b18c
Wood grain (light) | #c49a6c
Wood grain (dark) | #7a5233
Charcoal | #3a3c3f'::text);
