-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "arcsiteProjectId" TEXT;

-- AlterTable
ALTER TABLE "QuoteOption" ADD COLUMN     "arcsiteDrawingId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Quote_arcsiteProjectId_key" ON "Quote"("arcsiteProjectId");

