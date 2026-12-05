-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "qualBudget" DECIMAL(12,2),
ADD COLUMN     "qualDecisionMakers" BOOLEAN,
ADD COLUMN     "qualFinancing" TEXT,
ADD COLUMN     "qualHomeowner" BOOLEAN,
ADD COLUMN     "qualProjects" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "qualTimeline" TEXT;

-- CreateTable
CREATE TABLE "NoSaleReport" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "opportunityId" TEXT,
    "repId" TEXT,
    "outcome" TEXT NOT NULL,
    "decisionMakers" BOOLEAN,
    "objection" TEXT,
    "objectionNote" TEXT,
    "followUpAt" TIMESTAMP(3),
    "priceQuoted" DECIMAL(12,2),
    "likelihood" INTEGER,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NoSaleReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NoSaleReport_appointmentId_key" ON "NoSaleReport"("appointmentId");

-- CreateIndex
CREATE INDEX "NoSaleReport_opportunityId_idx" ON "NoSaleReport"("opportunityId");

-- CreateIndex
CREATE INDEX "NoSaleReport_createdAt_idx" ON "NoSaleReport"("createdAt");

-- AddForeignKey
ALTER TABLE "NoSaleReport" ADD CONSTRAINT "NoSaleReport_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoSaleReport" ADD CONSTRAINT "NoSaleReport_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NoSaleReport" ADD CONSTRAINT "NoSaleReport_repId_fkey" FOREIGN KEY ("repId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

