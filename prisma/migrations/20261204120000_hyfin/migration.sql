-- CreateTable
CREATE TABLE "HyfinInvoice" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "label" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HyfinInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HyfinPayment" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HyfinPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HyfinInvoice_invoiceId_idx" ON "HyfinInvoice"("invoiceId");

-- CreateIndex
CREATE INDEX "HyfinPayment_invoiceId_idx" ON "HyfinPayment"("invoiceId");
