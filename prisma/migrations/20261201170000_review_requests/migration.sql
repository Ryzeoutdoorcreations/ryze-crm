ALTER TABLE "Customer" ADD COLUMN "reviewOptOut" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "reviewOptOutNote" TEXT,
ADD COLUMN "reviewOptOutAt" TIMESTAMP(3),
ADD COLUMN "reviewOptOutById" TEXT;

CREATE TABLE "ReviewRequest" (
    "id" TEXT NOT NULL,
    "customerId" TEXT,
    "jobId" TEXT,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "via" TEXT,
    "test" BOOLEAN NOT NULL DEFAULT false,
    "testEmail" TEXT,
    "testName" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReviewRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReviewRequest_jobId_key" ON "ReviewRequest"("jobId");
CREATE INDEX "ReviewRequest_status_dueAt_idx" ON "ReviewRequest"("status", "dueAt");
CREATE INDEX "ReviewRequest_customerId_createdAt_idx" ON "ReviewRequest"("customerId", "createdAt");

ALTER TABLE "ReviewRequest" ADD CONSTRAINT "ReviewRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewRequest" ADD CONSTRAINT "ReviewRequest_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;
