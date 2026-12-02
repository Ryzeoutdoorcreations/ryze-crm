-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "jobberId" TEXT;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "customFields" JSONB;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "customFields" JSONB,
ADD COLUMN     "jobberAmounts" JSONB,
ADD COLUMN     "jobberStatus" TEXT;

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "customFields" JSONB,
ADD COLUMN     "jobberSalesperson" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "jobberId" TEXT,
ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "customFields" JSONB;

-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "customFields" JSONB,
ADD COLUMN     "jobberSalesperson" TEXT,
ADD COLUMN     "jobberStatus" TEXT;

-- AlterTable
ALTER TABLE "QuoteLineItem" ADD COLUMN     "jobberId" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "jobberId" TEXT;

-- AlterTable
ALTER TABLE "Visit" ADD COLUMN     "jobberAssignees" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "JobberRun" (
    "id" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "cursor" JSONB NOT NULL,
    "stats" JSONB NOT NULL DEFAULT '{}',
    "since" TIMESTAMP(3),
    "reconciliation" JSONB,
    "error" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "lastStepAt" TIMESTAMP(3),
    "createdById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "rolledBackAt" TIMESTAMP(3),

    CONSTRAINT "JobberRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobberRunItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "jobberId" TEXT NOT NULL,
    "model" TEXT,
    "rowId" TEXT,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobberRunItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobberRaw" (
    "id" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "jobberId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "hash" TEXT NOT NULL,
    "mappedHash" TEXT,
    "jobberUpdatedAt" TIMESTAMP(3),
    "firstRunId" TEXT,
    "lastRunId" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobberRaw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobberFile" (
    "id" TEXT NOT NULL,
    "jobberId" TEXT NOT NULL,
    "customerId" TEXT,
    "jobId" TEXT,
    "quoteId" TEXT,
    "invoiceId" TEXT,
    "parentEntity" TEXT NOT NULL,
    "parentJobberId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT,
    "sizeBytes" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "storage" TEXT,
    "storageKey" TEXT,
    "data" BYTEA,
    "photoId" TEXT,
    "sourceUrl" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "jobberCreatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobberFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLineItem" (
    "id" TEXT NOT NULL,
    "jobberId" TEXT,
    "invoiceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "quantity" DECIMAL(12,2) NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "unitCost" DECIMAL(12,2),
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxable" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InvoiceLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobLineItem" (
    "id" TEXT NOT NULL,
    "jobberId" TEXT,
    "jobId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "quantity" DECIMAL(12,2) NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "unitCost" DECIMAL(12,2),
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "JobLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobExpense" (
    "id" TEXT NOT NULL,
    "jobberId" TEXT,
    "jobId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "date" TIMESTAMP(3),
    "enteredBy" TEXT,
    "paidBy" TEXT,
    "reimbursableTo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobTimesheet" (
    "id" TEXT NOT NULL,
    "jobberId" TEXT,
    "jobId" TEXT,
    "userName" TEXT,
    "userId" TEXT,
    "startAt" TIMESTAMP(3),
    "endAt" TIMESTAMP(3),
    "durationSeconds" INTEGER,
    "label" TEXT,
    "note" TEXT,
    "approved" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JobTimesheet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "JobberRun_startedAt_idx" ON "JobberRun"("startedAt");

-- CreateIndex
CREATE INDEX "JobberRunItem_runId_action_idx" ON "JobberRunItem"("runId", "action");

-- CreateIndex
CREATE INDEX "JobberRunItem_runId_createdAt_idx" ON "JobberRunItem"("runId", "createdAt");

-- CreateIndex
CREATE INDEX "JobberRaw_entity_fetchedAt_idx" ON "JobberRaw"("entity", "fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "JobberRaw_entity_jobberId_key" ON "JobberRaw"("entity", "jobberId");

-- CreateIndex
CREATE UNIQUE INDEX "JobberFile_jobberId_key" ON "JobberFile"("jobberId");

-- CreateIndex
CREATE INDEX "JobberFile_status_idx" ON "JobberFile"("status");

-- CreateIndex
CREATE INDEX "JobberFile_customerId_idx" ON "JobberFile"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceLineItem_jobberId_key" ON "InvoiceLineItem"("jobberId");

-- CreateIndex
CREATE INDEX "InvoiceLineItem_invoiceId_idx" ON "InvoiceLineItem"("invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "JobLineItem_jobberId_key" ON "JobLineItem"("jobberId");

-- CreateIndex
CREATE INDEX "JobLineItem_jobId_idx" ON "JobLineItem"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "JobExpense_jobberId_key" ON "JobExpense"("jobberId");

-- CreateIndex
CREATE INDEX "JobExpense_jobId_idx" ON "JobExpense"("jobId");

-- CreateIndex
CREATE UNIQUE INDEX "JobTimesheet_jobberId_key" ON "JobTimesheet"("jobberId");

-- CreateIndex
CREATE INDEX "JobTimesheet_jobId_idx" ON "JobTimesheet"("jobId");

-- CreateIndex
CREATE INDEX "JobTimesheet_startAt_idx" ON "JobTimesheet"("startAt");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_jobberId_key" ON "Activity"("jobberId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_jobberId_key" ON "Payment"("jobberId");

-- CreateIndex
CREATE UNIQUE INDEX "QuoteLineItem_jobberId_key" ON "QuoteLineItem"("jobberId");

-- CreateIndex
CREATE UNIQUE INDEX "User_jobberId_key" ON "User"("jobberId");

-- AddForeignKey
ALTER TABLE "JobberRunItem" ADD CONSTRAINT "JobberRunItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "JobberRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobberFile" ADD CONSTRAINT "JobberFile_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLineItem" ADD CONSTRAINT "InvoiceLineItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobLineItem" ADD CONSTRAINT "JobLineItem_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobExpense" ADD CONSTRAINT "JobExpense_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobTimesheet" ADD CONSTRAINT "JobTimesheet_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE SET NULL ON UPDATE CASCADE;

