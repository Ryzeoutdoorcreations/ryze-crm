-- Drawing swatches: the pattern a price book item fills shapes with on site drawings
ALTER TABLE "Product" ADD COLUMN "swatchMime" TEXT;
ALTER TABLE "Product" ADD COLUMN "swatchData" BYTEA;
ALTER TABLE "Product" ADD COLUMN "swatchFt" DECIMAL(6,2);
