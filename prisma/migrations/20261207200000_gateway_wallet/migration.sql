-- Card gateway customers + wallets, and declines with the processor's own code (2026-12-07)
ALTER TABLE "Customer" ADD COLUMN "gatewayCustomerId" INTEGER;
CREATE UNIQUE INDEX "Customer_gatewayCustomerId_key" ON "Customer"("gatewayCustomerId");

ALTER TABLE "SavedCard" ADD COLUMN "paymentMethodId" INTEGER,
  ADD COLUMN "walletTriedAt" TIMESTAMP(3),
  ADD COLUMN "walletError" TEXT;

CREATE TABLE "CardDecline" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" TEXT,
    "statusCode" TEXT,
    "code" TEXT,
    "message" TEXT,
    "details" TEXT,
    "avs" TEXT,
    "cvv" TEXT,
    "kind" TEXT NOT NULL,
    "serious" BOOLEAN NOT NULL DEFAULT false,
    "who" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CardDecline_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CardDecline_invoiceId_createdAt_idx" ON "CardDecline"("invoiceId", "createdAt");
CREATE INDEX "CardDecline_customerId_createdAt_idx" ON "CardDecline"("customerId", "createdAt");
