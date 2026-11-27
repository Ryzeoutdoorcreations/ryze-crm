-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "approvedByName" TEXT,
ADD COLUMN     "approvedOptionId" TEXT,
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "discountApprovedById" TEXT,
ADD COLUMN     "discountStatus" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "publicToken" TEXT;

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Quote_publicToken_key" ON "Quote"("publicToken");

