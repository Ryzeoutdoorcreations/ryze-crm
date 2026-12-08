-- Second phone number on customers (spouse, work…), additive only
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "phone2" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "phone2Label" TEXT;
CREATE INDEX IF NOT EXISTS "Customer_phone2_idx" ON "Customer"("phone2");
