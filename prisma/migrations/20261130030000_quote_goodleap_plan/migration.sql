-- AlterTable: the GoodLeap plan the rep picks on the quote (David 2026-11-29); over the cap it only warns
ALTER TABLE "Quote" ADD COLUMN     "dealerFeePercent" DECIMAL(5,2),
ADD COLUMN     "goodleapPlan" TEXT;
