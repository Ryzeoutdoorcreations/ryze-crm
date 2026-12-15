-- Subcontractor invoices sent from the app after the job (David 2026-12-15).
CREATE TABLE "SubInvoice" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "crewMemberId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "refNumber" TEXT,
    "lines" JSONB NOT NULL,
    "extras" JSONB NOT NULL,
    "lineTotal" DECIMAL(12,2) NOT NULL,
    "extraTotal" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SubInvoice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SubInvoice_jobId_crewMemberId_key" ON "SubInvoice"("jobId", "crewMemberId");
CREATE INDEX "SubInvoice_status_submittedAt_idx" ON "SubInvoice"("status", "submittedAt");
ALTER TABLE "SubInvoice" ADD CONSTRAINT "SubInvoice_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SubInvoice" ADD CONSTRAINT "SubInvoice_crewMemberId_fkey" FOREIGN KEY ("crewMemberId") REFERENCES "CrewMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;
