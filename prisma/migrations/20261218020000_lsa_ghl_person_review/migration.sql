-- LSA → GoHighLevel review: a person's note / decision on a lead (written only by the Settings card, never by the sync),
-- and an index for the per-account stale sweep (2026-12-18). Additive only: new nullable columns and one index.
ALTER TABLE "LsaGhlSync" ADD COLUMN "reviewNote" TEXT;
ALTER TABLE "LsaGhlSync" ADD COLUMN "reviewedById" TEXT;
ALTER TABLE "LsaGhlSync" ADD COLUMN "reviewedAt" TIMESTAMP(3);
CREATE INDEX "LsaGhlSync_accountId_status_updatedAt_idx" ON "LsaGhlSync"("accountId", "status", "updatedAt");
