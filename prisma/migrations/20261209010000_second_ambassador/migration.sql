-- Second brand ambassador on an events lead (both get credit, bonus split 50/50). Additive only.
ALTER TABLE "Opportunity" ADD COLUMN IF NOT EXISTS "eventWorker2Id" TEXT;
CREATE INDEX IF NOT EXISTS "Opportunity_eventWorker2Id_idx" ON "Opportunity"("eventWorker2Id");
DO $$ BEGIN
  ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_eventWorker2Id_fkey" FOREIGN KEY ("eventWorker2Id") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
