-- CreateTable
CREATE TABLE "JobAdjustment" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "chargeTo" TEXT NOT NULL,
    "repId" TEXT,
    "crewMemberId" TEXT,
    "item" TEXT,
    "quantity" DECIMAL(12,2),
    "unit" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdById" TEXT,
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobAdjustment_jobId_idx" ON "JobAdjustment"("jobId");

-- CreateIndex
CREATE INDEX "JobAdjustment_repId_idx" ON "JobAdjustment"("repId");

-- CreateIndex
CREATE INDEX "JobAdjustment_crewMemberId_idx" ON "JobAdjustment"("crewMemberId");

-- AddForeignKey
ALTER TABLE "JobAdjustment" ADD CONSTRAINT "JobAdjustment_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;
