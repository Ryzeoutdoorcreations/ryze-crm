-- CreateTable
CREATE TABLE "PergolaDraft" (
    "id" TEXT NOT NULL,
    "title" TEXT,
    "design" JSONB,
    "imageMime" TEXT,
    "imageData" BYTEA,
    "createdById" TEXT NOT NULL,
    "customerId" TEXT,
    "quoteId" TEXT,
    "linkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PergolaDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PergolaDraft_createdById_linkedAt_idx" ON "PergolaDraft"("createdById", "linkedAt");

-- AddForeignKey
ALTER TABLE "PergolaDraft" ADD CONSTRAINT "PergolaDraft_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
