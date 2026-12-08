-- "Customer opened the quote" team alerts: when the last one went (at most one a day per quote). Additive only.
ALTER TABLE "Quote" ADD COLUMN IF NOT EXISTS "viewAlertedAt" TIMESTAMP(3);
