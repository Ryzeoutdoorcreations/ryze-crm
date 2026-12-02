-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN "card" JSONB,
ADD COLUMN "editedAt" TIMESTAMP(3),
ADD COLUMN "refKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ChatMessage_refKey_key" ON "ChatMessage"("refKey");
