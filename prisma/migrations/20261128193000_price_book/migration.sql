-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "arcsiteProductId" TEXT,
ADD COLUMN     "choiceGroup" TEXT,
ADD COLUMN     "imageData" BYTEA,
ADD COLUMN     "imageMime" TEXT,
ADD COLUMN     "section" TEXT,
ADD COLUMN     "sku" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "Product_sku_idx" ON "Product"("sku");

