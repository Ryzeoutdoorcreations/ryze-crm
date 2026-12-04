-- Stripe online payments: one row per Checkout already recorded, so a payment is never counted twice.
CREATE TABLE "StripeCheckout" (
    "sessionId" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StripeCheckout_pkey" PRIMARY KEY ("sessionId")
);
CREATE INDEX "StripeCheckout_invoiceId_idx" ON "StripeCheckout"("invoiceId");
