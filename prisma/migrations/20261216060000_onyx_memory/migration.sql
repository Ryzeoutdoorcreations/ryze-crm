-- CreateTable
CREATE TABLE "OnyxMemory" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "forEveryone" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnyxMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OnyxMemory_userId_idx" ON "OnyxMemory"("userId");

-- CreateIndex
CREATE INDEX "OnyxMemory_forEveryone_idx" ON "OnyxMemory"("forEveryone");

-- AddForeignKey
ALTER TABLE "OnyxMemory" ADD CONSTRAINT "OnyxMemory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

