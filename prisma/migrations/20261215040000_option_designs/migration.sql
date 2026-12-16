-- David 2026-12-15: every quote option has its own 3D pergola / BBQ design (a copied quote or Option B can be changed on
-- its own). Designs move from the quote onto the option that holds their quote lines (else the quote's first option),
-- and their pictures get that option's id. The old Quote columns stay as they were (nothing uses them now).
ALTER TABLE "QuoteOption" ADD COLUMN "pergolaDesign" JSONB;
ALTER TABLE "QuoteOption" ADD COLUMN "bbqDesign" JSONB;

WITH pick AS (
  SELECT q."id" AS quote_id,
    COALESCE(
      (SELECT o."id" FROM "QuoteOption" o JOIN "QuoteLineItem" l ON l."optionId" = o."id"
        WHERE o."quoteId" = q."id" AND l."designKey" = 'pergola3d' ORDER BY o."order" LIMIT 1),
      (SELECT o."id" FROM "QuoteOption" o WHERE o."quoteId" = q."id" ORDER BY o."order", o."id" LIMIT 1)) AS option_id
  FROM "Quote" q WHERE q."pergolaDesign" IS NOT NULL
)
UPDATE "QuoteOption" o SET "pergolaDesign" = q."pergolaDesign"
FROM pick JOIN "Quote" q ON q."id" = pick.quote_id
WHERE o."id" = pick.option_id;

WITH pick AS (
  SELECT q."id" AS quote_id,
    COALESCE(
      (SELECT o."id" FROM "QuoteOption" o JOIN "QuoteLineItem" l ON l."optionId" = o."id"
        WHERE o."quoteId" = q."id" AND l."designKey" = 'bbq3d' ORDER BY o."order" LIMIT 1),
      (SELECT o."id" FROM "QuoteOption" o WHERE o."quoteId" = q."id" ORDER BY o."order", o."id" LIMIT 1)) AS option_id
  FROM "Quote" q WHERE q."bbqDesign" IS NOT NULL
)
UPDATE "QuoteOption" o SET "bbqDesign" = q."bbqDesign"
FROM pick JOIN "Quote" q ON q."id" = pick.quote_id
WHERE o."id" = pick.option_id;

-- the design pictures belong to the option the design went to
UPDATE "QuoteImage" i SET "optionId" = o."id"
FROM "QuoteOption" o
WHERE i."optionId" IS NULL AND i."lineItemId" IS NULL AND o."quoteId" = i."quoteId" AND o."pergolaDesign" IS NOT NULL
  AND (i."source" = 'pergola3d' OR i."source" LIKE 'pergola3d:%');

UPDATE "QuoteImage" i SET "optionId" = o."id"
FROM "QuoteOption" o
WHERE i."optionId" IS NULL AND i."lineItemId" IS NULL AND o."quoteId" = i."quoteId" AND o."bbqDesign" IS NOT NULL
  AND i."source" = 'bbq3d';
