-- AlterTable
ALTER TABLE "Customer" ADD COLUMN "ghlContactId" TEXT,
ADD COLUMN "textOptOut" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TextMessage" (
    "id" TEXT NOT NULL,
    "customerId" TEXT,
    "phone" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "mediaUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT,
    "error" TEXT,
    "ghlMessageId" TEXT,
    "ghlConversationId" TEXT,
    "userId" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TextMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_ghlContactId_key" ON "Customer"("ghlContactId");

-- CreateIndex
CREATE UNIQUE INDEX "TextMessage_ghlMessageId_key" ON "TextMessage"("ghlMessageId");

-- CreateIndex
CREATE INDEX "TextMessage_customerId_sentAt_idx" ON "TextMessage"("customerId", "sentAt");

-- CreateIndex
CREATE INDEX "TextMessage_phone_sentAt_idx" ON "TextMessage"("phone", "sentAt");

-- CreateIndex
CREATE INDEX "TextMessage_direction_readAt_idx" ON "TextMessage"("direction", "readAt");

-- AddForeignKey
ALTER TABLE "TextMessage" ADD CONSTRAINT "TextMessage_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TextMessage" ADD CONSTRAINT "TextMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
