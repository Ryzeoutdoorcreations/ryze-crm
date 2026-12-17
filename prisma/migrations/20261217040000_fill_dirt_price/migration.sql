-- Fill dirt priced at $200 a ton (David 2026-12-16). Only changes the item while it's still at the $0 it was added with,
-- so a price set later in the price book is kept.
UPDATE "Product" SET "price" = 200, "updatedAt" = NOW() WHERE "id" = 'fill_dirt' AND "price" = 0;
