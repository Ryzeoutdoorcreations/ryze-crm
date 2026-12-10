-- Out-of-town prices (David 2026-12-09): the extra folded into a quote line's price, and the quote's in/out-of-town choice.
ALTER TABLE "QuoteLineItem" ADD COLUMN IF NOT EXISTS "townUp" DECIMAL(12,2);
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "outOfTown" BOOLEAN;
