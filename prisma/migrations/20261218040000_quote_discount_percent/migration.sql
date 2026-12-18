-- Remember a discount typed as a percent (David 2026-12-17: it kept going back to $ after saving)
ALTER TABLE "Quote" ADD COLUMN "discountPercent" DECIMAL(6,3);
