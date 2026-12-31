-- LSA → GoHighLevel lead sync dedupe table (off by default). Additive only.
CREATE TABLE "LsaGhlSync" (
    "id" TEXT NOT NULL,
    "lsaLeadId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "leadType" TEXT,
    "ghlContactId" TEXT,
    "ghlNew" BOOLEAN NOT NULL DEFAULT false,
    "opportunity" BOOLEAN NOT NULL DEFAULT false,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LsaGhlSync_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LsaGhlSync_lsaLeadId_key" ON "LsaGhlSync"("lsaLeadId");
CREATE INDEX "LsaGhlSync_ghlContactId_idx" ON "LsaGhlSync"("ghlContactId");
CREATE INDEX "LsaGhlSync_status_idx" ON "LsaGhlSync"("status");
