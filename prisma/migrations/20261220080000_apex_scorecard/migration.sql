-- Apex scorecard (2026-12-20): additive only.
ALTER TABLE "NoSaleReport" ADD COLUMN "modCall" TEXT;
ALTER TABLE "NoSaleReport" ADD COLUMN "modCallById" TEXT;
ALTER TABLE "NoSaleReport" ADD COLUMN "modCallNote" TEXT;

CREATE TABLE "ApexSnapshot" (
    "id" TEXT NOT NULL,
    "weekEnding" TIMESTAMP(3) NOT NULL,
    "repId" TEXT NOT NULL,
    "repName" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "total" DOUBLE PRECISION,
    "earned" DOUBLE PRECISION NOT NULL,
    "measurable" DOUBLE PRECISION NOT NULL,
    "provisional" BOOLEAN NOT NULL,
    "scoreClass" TEXT,
    "rank" INTEGER,
    "data" JSONB NOT NULL,
    "correctionOfId" TEXT,
    "correctionNote" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApexSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ApexSnapshot_repId_weekEnding_idx" ON "ApexSnapshot"("repId", "weekEnding");
CREATE INDEX "ApexSnapshot_weekEnding_idx" ON "ApexSnapshot"("weekEnding");
