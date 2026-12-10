-- Price raise on quotes (David 2026-12-09)
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "raisePercent" DECIMAL(5,2);
ALTER TABLE "QuoteLineItem" ADD COLUMN IF NOT EXISTS "raiseUp" DECIMAL(12,2);
