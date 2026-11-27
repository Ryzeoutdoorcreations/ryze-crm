-- CreateTable
CREATE TABLE "ImportChunk" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "records" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImportChunk_batchId_seq_idx" ON "ImportChunk"("batchId", "seq");

