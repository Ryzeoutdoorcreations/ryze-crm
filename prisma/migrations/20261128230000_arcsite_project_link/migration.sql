-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "arcsiteProjectId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_arcsiteProjectId_key" ON "Opportunity"("arcsiteProjectId");

