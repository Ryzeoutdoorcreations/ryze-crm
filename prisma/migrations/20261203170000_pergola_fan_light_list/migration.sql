-- Pergola designer: one fan and one light option (David, 2026-12-03) replace the starter lists.
-- Only removes saved lists that are still exactly the old starter lists. Edited lists are kept.
DELETE FROM "Setting" WHERE "key" = 'pergola.fans' AND "value" = to_jsonb('52" outdoor ceiling fan
60" outdoor ceiling fan
52" fan with light kit'::text);
DELETE FROM "Setting" WHERE "key" = 'pergola.lights' AND "value" = to_jsonb('LED can lights
LED puck lights
LED strip lights (along beams)
String lights'::text);
