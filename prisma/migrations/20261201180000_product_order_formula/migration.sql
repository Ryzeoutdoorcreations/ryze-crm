-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "poOp" TEXT NOT NULL DEFAULT 'divide';


-- David 2026-12-01: turf is bought by the roll length: sq ft on the quote ÷ 15 (roll width) = lin ft of roll, rounded up.
-- Only turf items that are ordered and have no formula yet; installation, removal, infill and accessories are left alone.
UPDATE "Product" SET "poUnit" = 'lin ft', "poPer" = 15, "poOp" = 'divide', "poRounding" = 'up'
WHERE "name" ILIKE '%turf%' AND "onPo" = true AND "poUnit" IS NULL
  AND "name" !~* '(install|remov|demo|infill|sand|cup|flag|kit|maintenance|package|tool|nail|staple|tape|glue|edging)';
