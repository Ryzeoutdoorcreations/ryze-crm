-- DropIndex
DROP INDEX "InstallRate_sheetId_name_key";

-- AlterTable
ALTER TABLE "InstallRate" ADD COLUMN     "matches" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "maxQty" DECIMAL(12,2),
ADD COLUMN     "minQty" DECIMAL(12,2),
ADD COLUMN     "order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rateOutOfTown" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "RateSheet" ADD COLUMN     "outOfTownCities" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "InstallRate_sheetId_idx" ON "InstallRate"("sheetId");

-- AlterTable
ALTER TABLE "InstallRate" ADD COLUMN     "service" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "ServiceLink" (
    "id" TEXT NOT NULL,
    "productId" TEXT,
    "lineName" TEXT,
    "service" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceLink_productId_key" ON "ServiceLink"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceLink_lineName_key" ON "ServiceLink"("lineName");

