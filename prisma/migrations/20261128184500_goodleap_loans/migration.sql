-- CreateTable
CREATE TABLE "FinancingLoan" (
    "id" TEXT NOT NULL,
    "goodleapLoanId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "opportunityId" TEXT,
    "jobId" TEXT,
    "amount" DECIMAL(12,2),
    "status" TEXT,
    "applicantName" TEXT,
    "referenceNumber" TEXT,
    "installCompleteAt" TIMESTAMP(3),
    "raw" JSONB,
    "rawStatus" JSONB,
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancingLoan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancingLoan_goodleapLoanId_key" ON "FinancingLoan"("goodleapLoanId");

-- CreateIndex
CREATE INDEX "FinancingLoan_customerId_idx" ON "FinancingLoan"("customerId");

-- CreateIndex
CREATE INDEX "FinancingLoan_jobId_idx" ON "FinancingLoan"("jobId");

