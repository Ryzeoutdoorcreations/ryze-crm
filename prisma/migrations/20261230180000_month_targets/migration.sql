-- Targets by month (David, 2026-12-30). Additive: CompanyTarget keeps the starting targets.
CREATE TABLE "MonthTarget" (
    "id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "userId" TEXT NOT NULL DEFAULT '',
    "value" DOUBLE PRECISION,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthTarget_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MonthTarget_month_key_userId_key" ON "MonthTarget"("month", "key", "userId");
