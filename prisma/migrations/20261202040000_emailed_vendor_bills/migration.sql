-- AlterTable
ALTER TABLE "VendorBill" ADD COLUMN     "emailFrom" TEXT,
ADD COLUMN     "emailId" TEXT,
ADD COLUMN     "emailPartId" TEXT,
ADD COLUMN     "emailSubject" TEXT,
ADD COLUMN     "jobRef" TEXT,
ADD COLUMN     "matchNote" TEXT,
ADD COLUMN     "poRef" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'upload',
ALTER COLUMN "jobId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "VendorBill_emailPartId_key" ON "VendorBill"("emailPartId");

-- CreateIndex
CREATE INDEX "VendorBill_emailId_idx" ON "VendorBill"("emailId");

