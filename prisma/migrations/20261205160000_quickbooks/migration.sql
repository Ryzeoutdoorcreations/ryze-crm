-- CreateTable
CREATE TABLE "QboLink" (
    "id" TEXT NOT NULL,
    "realmId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "localId" TEXT NOT NULL,
    "qboId" TEXT,
    "syncToken" TEXT,
    "hash" TEXT,
    "error" TEXT,
    "label" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QboLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "QboLink_realmId_kind_localId_key" ON "QboLink"("realmId", "kind", "localId");

-- CreateIndex
CREATE INDEX "QboLink_realmId_error_idx" ON "QboLink"("realmId", "error");
