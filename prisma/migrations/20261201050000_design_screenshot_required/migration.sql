-- David (2026-11-30): a screenshot of the design is a required site survey photo, and the install can't be booked without it.
ALTER TABLE "PhotoRequirement" ADD COLUMN "requiredToBook" BOOLEAN NOT NULL DEFAULT false;

-- If the required photo list already exists, add the design screenshot at the top (a fresh list gets it from the defaults).
INSERT INTO "PhotoRequirement" ("id", "name", "phase", "help", "order", "active", "requiredToBook")
SELECT gen_random_uuid()::text, 'Design screenshot', 'site_survey', 'Upload a screenshot of the design (ArcSite). Needed before the install can be booked', -1, true, true
WHERE EXISTS (SELECT 1 FROM "PhotoRequirement")
  AND NOT EXISTS (SELECT 1 FROM "PhotoRequirement" WHERE "name" = 'Design screenshot' AND "active");
