-- CreateTable
CREATE TABLE "SiteDrawing" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "propertyId" TEXT,
    "opportunityId" TEXT,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "quoteId" TEXT,
    "optionId" TEXT,
    "imageMime" TEXT,
    "imageData" BYTEA,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteDrawing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteDrawing_customerId_idx" ON "SiteDrawing"("customerId");

-- CreateIndex
CREATE INDEX "SiteDrawing_quoteId_idx" ON "SiteDrawing"("quoteId");

-- AddForeignKey
ALTER TABLE "SiteDrawing" ADD CONSTRAINT "SiteDrawing_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
