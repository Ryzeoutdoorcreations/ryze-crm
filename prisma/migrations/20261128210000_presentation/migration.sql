-- AlterTable
ALTER TABLE "Quote" ADD COLUMN     "incentiveAmount" DECIMAL(12,2),
ADD COLUMN     "incentiveExpiresAt" TIMESTAMP(3),
ADD COLUMN     "incentiveLabel" TEXT,
ADD COLUMN     "incentiveStatus" TEXT;

-- CreateTable
CREATE TABLE "PresentationSlide" (
    "id" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "imageMime" TEXT,
    "imageData" BYTEA,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PresentationSlide_pkey" PRIMARY KEY ("id")
);

