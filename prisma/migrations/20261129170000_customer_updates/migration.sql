-- CreateTable
CREATE TABLE "JobCustomerUpdate" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ref" TEXT,
    "body" TEXT NOT NULL,
    "channels" TEXT NOT NULL,
    "sentById" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobCustomerUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobCustomerUpdate_jobId_kind_idx" ON "JobCustomerUpdate"("jobId", "kind");

-- AddForeignKey
ALTER TABLE "JobCustomerUpdate" ADD CONSTRAINT "JobCustomerUpdate_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

