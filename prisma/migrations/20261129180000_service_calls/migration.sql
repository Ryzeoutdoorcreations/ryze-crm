-- CreateTable
CREATE TABLE "ServiceCall" (
    "id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "customerId" TEXT NOT NULL,
    "originalJobId" TEXT,
    "jobId" TEXT NOT NULL,
    "category" TEXT,
    "issue" TEXT NOT NULL,
    "coverage" TEXT NOT NULL DEFAULT 'check',
    "status" TEXT NOT NULL DEFAULT 'open',
    "reportedVia" TEXT,
    "resolution" TEXT,
    "createdById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServiceCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCall_number_key" ON "ServiceCall"("number");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCall_jobId_key" ON "ServiceCall"("jobId");

-- CreateIndex
CREATE INDEX "ServiceCall_customerId_idx" ON "ServiceCall"("customerId");

-- CreateIndex
CREATE INDEX "ServiceCall_originalJobId_idx" ON "ServiceCall"("originalJobId");

-- CreateIndex
CREATE INDEX "ServiceCall_status_createdAt_idx" ON "ServiceCall"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "ServiceCall" ADD CONSTRAINT "ServiceCall_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceCall" ADD CONSTRAINT "ServiceCall_originalJobId_fkey" FOREIGN KEY ("originalJobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ServiceCall" ADD CONSTRAINT "ServiceCall_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

