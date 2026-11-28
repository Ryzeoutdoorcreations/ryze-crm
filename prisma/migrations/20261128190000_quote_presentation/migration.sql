-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "approvedSignature" TEXT;

-- AlterTable
ALTER TABLE "QuoteLineItem" ADD COLUMN     "choiceGroup" TEXT;

-- CreateTable
CREATE TABLE "QuoteImage" (
    "id" TEXT NOT NULL,
    "quoteId" TEXT NOT NULL,
    "optionId" TEXT,
    "source" TEXT,
    "mime" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuoteImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuoteImage_quoteId_idx" ON "QuoteImage"("quoteId");

-- AddForeignKey
ALTER TABLE "QuoteImage" ADD CONSTRAINT "QuoteImage_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

