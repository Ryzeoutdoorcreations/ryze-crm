-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "paymentChosenAt" TIMESTAMP(3);


-- Contracts signed before this change already had their payment chosen.
UPDATE "Contract" SET "paymentChosenAt" = COALESCE("signedAt", "createdAt") WHERE "status" = 'signed';
