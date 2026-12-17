-- Google Ads + LSA read-only sync (David 2026-12-16): daily campaign spend and LSA leads (charged / credited). Additive only.
CREATE TABLE "AdSpendDay" (
    "id" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "campaignName" TEXT NOT NULL,
    "channel" TEXT,
    "sourceName" TEXT NOT NULL,
    "cost" DECIMAL(12,2) NOT NULL,
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "conversions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdSpendDay_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdSpendDay_platform_accountId_date_campaignId_key" ON "AdSpendDay"("platform", "accountId", "date", "campaignId");
CREATE INDEX "AdSpendDay_date_idx" ON "AdSpendDay"("date");

CREATE TABLE "LsaLead" (
    "id" TEXT NOT NULL,
    "googleId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "campaignId" TEXT,
    "leadType" TEXT,
    "leadStatus" TEXT,
    "charged" BOOLEAN NOT NULL DEFAULT false,
    "creditState" TEXT,
    "creditUpdatedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "categoryId" TEXT,
    "serviceId" TEXT,
    "customerId" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LsaLead_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LsaLead_googleId_key" ON "LsaLead"("googleId");
CREATE INDEX "LsaLead_receivedAt_idx" ON "LsaLead"("receivedAt");
CREATE INDEX "LsaLead_phone_idx" ON "LsaLead"("phone");
