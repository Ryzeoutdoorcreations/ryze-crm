-- David (2026-11-30): site survey photos are numbered areas (Area 1, 2, 3...) instead of named spots, and there are no required Before photos.
-- Photos already taken stay linked to the same rows, so they just show the new names.
UPDATE "PhotoRequirement" SET "name" = 'Area 1', "help" = NULL WHERE "phase" = 'site_survey' AND "name" = 'Front yard';
UPDATE "PhotoRequirement" SET "name" = 'Area 2', "help" = NULL WHERE "phase" = 'site_survey' AND "name" = 'Back yard';
UPDATE "PhotoRequirement" SET "name" = 'Area 3', "help" = NULL WHERE "phase" = 'site_survey' AND "name" = 'Side yard and gate width';
UPDATE "PhotoRequirement" SET "name" = 'Area 4', "help" = NULL WHERE "phase" = 'site_survey' AND "name" = 'Sprinkler valves and timer';
UPDATE "PhotoRequirement" SET "name" = 'Area 5', "help" = NULL WHERE "phase" = 'site_survey' AND "name" = 'Problem areas';
UPDATE "PhotoRequirement" SET "active" = false WHERE "phase" = 'before';
UPDATE "PhotoRequirement" SET "help" = 'Same angles as the site survey photos' WHERE "phase" = 'after' AND "help" = 'Same angles as the Before photos';
