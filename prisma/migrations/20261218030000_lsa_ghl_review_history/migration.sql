-- LSA → GoHighLevel review: history of a person's notes / Done / Check again (2026-12-18). Additive only: a new table.
CREATE TABLE "LsaGhlReviewEvent" (
    "id" TEXT NOT NULL,
    "lsaLeadId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "userId" TEXT NOT NULL,
    "statusBefore" TEXT NOT NULL,
    "statusAfter" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LsaGhlReviewEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LsaGhlReviewEvent_accountId_lsaLeadId_createdAt_idx" ON "LsaGhlReviewEvent"("accountId", "lsaLeadId", "createdAt");
