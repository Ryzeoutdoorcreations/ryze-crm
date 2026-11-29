-- AlterTable
ALTER TABLE "CrewMember" ADD COLUMN     "rateSheetId" TEXT;

-- CreateTable
CREATE TABLE "RateSheet" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RateSheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InstallRate" (
    "id" TEXT NOT NULL,
    "sheetId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productId" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'ea',
    "rate" DECIMAL(12,2) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstallRate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "repId" TEXT,
    "crewMemberId" TEXT,
    "expected" DECIMAL(12,2) NOT NULL,
    "invoiced" DECIMAL(12,2),
    "deductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "amount" DECIMAL(12,2) NOT NULL,
    "details" JSONB,
    "note" TEXT,
    "finalizedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RateSheet_name_key" ON "RateSheet"("name");

-- CreateIndex
CREATE UNIQUE INDEX "InstallRate_sheetId_name_key" ON "InstallRate"("sheetId", "name");

-- CreateIndex
CREATE INDEX "Payout_jobId_idx" ON "Payout"("jobId");

-- CreateIndex
CREATE INDEX "Payout_kind_createdAt_idx" ON "Payout"("kind", "createdAt");

-- AddForeignKey
ALTER TABLE "CrewMember" ADD CONSTRAINT "CrewMember_rateSheetId_fkey" FOREIGN KEY ("rateSheetId") REFERENCES "RateSheet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstallRate" ADD CONSTRAINT "InstallRate_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "RateSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Ryze's two install rate sheets (David, 2026-11-29); renamed and filled in on Settings > Crews > Install rates
INSERT INTO "RateSheet" ("id", "name", "order") VALUES ('ratesheet_1', 'Rate sheet 1', 0), ('ratesheet_2', 'Rate sheet 2', 1);
