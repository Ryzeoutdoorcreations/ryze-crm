-- AlterTable
ALTER TABLE "PurchaseOrder" ADD COLUMN     "pergolaInstallId" TEXT,
ALTER COLUMN "jobId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PergolaInstall" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "customerId" TEXT NOT NULL,
    "contractId" TEXT,
    "jobId" TEXT,
    "stage" TEXT NOT NULL DEFAULT 'site_visit',
    "stageEnteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "installerId" TEXT,
    "siteVisitAt" TIMESTAMP(3),
    "installAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "items" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PergolaInstall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PergolaInstall_number_key" ON "PergolaInstall"("number");

-- CreateIndex
CREATE UNIQUE INDEX "PergolaInstall_contractId_key" ON "PergolaInstall"("contractId");

-- CreateIndex
CREATE INDEX "PergolaInstall_stage_idx" ON "PergolaInstall"("stage");

-- CreateIndex
CREATE INDEX "PergolaInstall_installerId_idx" ON "PergolaInstall"("installerId");

-- CreateIndex
CREATE INDEX "PergolaInstall_customerId_idx" ON "PergolaInstall"("customerId");

-- CreateIndex
CREATE INDEX "PergolaInstall_jobId_idx" ON "PergolaInstall"("jobId");

-- CreateIndex
CREATE INDEX "PurchaseOrder_pergolaInstallId_idx" ON "PurchaseOrder"("pergolaInstallId");

-- AddForeignKey
ALTER TABLE "PurchaseOrder" ADD CONSTRAINT "PurchaseOrder_pergolaInstallId_fkey" FOREIGN KEY ("pergolaInstallId") REFERENCES "PergolaInstall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PergolaInstall" ADD CONSTRAINT "PergolaInstall_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PergolaInstall" ADD CONSTRAINT "PergolaInstall_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PergolaInstall" ADD CONSTRAINT "PergolaInstall_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PergolaInstall" ADD CONSTRAINT "PergolaInstall_installerId_fkey" FOREIGN KEY ("installerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

