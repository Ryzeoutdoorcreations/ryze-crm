-- AlterTable
ALTER TABLE "FinancingLoan" ADD COLUMN     "quoteId" TEXT,
ADD COLUMN     "shareEmail" TEXT,
ADD COLUMN     "shareLink" TEXT,
ALTER COLUMN "goodleapLoanId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "FinancingLoan_referenceNumber_key" ON "FinancingLoan"("referenceNumber");

