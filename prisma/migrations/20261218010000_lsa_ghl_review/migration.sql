-- LSA → GoHighLevel sync, review mode + in-flight write marks (2026-12-17). Additive only: new nullable/defaulted
-- columns and one index. "ghlNew" and "opportunity" from the first migration stay but are no longer used.
ALTER TABLE "LsaGhlSync" ADD COLUMN "claimedBy" TEXT;
ALTER TABLE "LsaGhlSync" ADD COLUMN "owned" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "LsaGhlSync" ADD COLUMN "tagsAdded" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "LsaGhlSync" ADD COLUMN "noteAdded" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "LsaGhlSync" ADD COLUMN "inflight" TEXT;
CREATE INDEX "LsaGhlSync_status_updatedAt_idx" ON "LsaGhlSync"("status", "updatedAt");
