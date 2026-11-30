-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "onPo" BOOLEAN NOT NULL DEFAULT false;


-- First guess for existing items (David 2026-11-29): real products go on POs; installation, labor, demo and other work don't.
-- Same rule as guessOnPo in src/lib/purchasing-defaults.ts. Editable per item in the price book.
UPDATE "Product" SET "onPo" = true
WHERE "category" <> 'service'
  AND "name" !~* '(install|demo|removal|remove|labor|labour|prep|grading|support|logistics|terms|maintenance|connection|permit|repair|cleanup|clean-up|haul)';
