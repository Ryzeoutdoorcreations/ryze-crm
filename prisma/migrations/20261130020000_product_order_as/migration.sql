-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "poPer" DECIMAL(12,3),
ADD COLUMN     "poRounding" TEXT NOT NULL DEFAULT 'up',
ADD COLUMN     "poUnit" TEXT;


-- David 2026-11-29: infill is quoted by the sq ft but bought by the bag, 1 bag per 25 sq ft, rounded down to even bags.
UPDATE "Product" SET "poUnit" = 'bag', "poPer" = 25, "poRounding" = 'down' WHERE "name" ILIKE '%infill%';
