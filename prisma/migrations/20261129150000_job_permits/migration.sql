-- CreateTable
CREATE TABLE "JobPermit" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'needed',
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "number" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobPermit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobPermitFile" (
    "id" TEXT NOT NULL,
    "permitId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobPermitFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobPermit_jobId_idx" ON "JobPermit"("jobId");

-- CreateIndex
CREATE INDEX "JobPermit_status_idx" ON "JobPermit"("status");

-- CreateIndex
CREATE INDEX "JobPermitFile_permitId_idx" ON "JobPermitFile"("permitId");

-- AddForeignKey
ALTER TABLE "JobPermit" ADD CONSTRAINT "JobPermit_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobPermitFile" ADD CONSTRAINT "JobPermitFile_permitId_fkey" FOREIGN KEY ("permitId") REFERENCES "JobPermit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

