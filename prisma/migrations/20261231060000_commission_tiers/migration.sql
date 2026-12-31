-- Tiered rep commission + month-end true-up (David, 2026-12-30, from the signed commission addendum). Additive only.
-- One row per rep per month once the month is over: the closing ratio and the rate every job sold that month earns.
CREATE TABLE "CommissionMonth" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "sales" INTEGER NOT NULL,
    "sits" INTEGER NOT NULL,
    "baseRate" DECIMAL(5,2) NOT NULL,
    "ratePct" DECIMAL(5,2) NOT NULL,
    "lockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recheckedById" TEXT,

    CONSTRAINT "CommissionMonth_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CommissionMonth_userId_month_key" ON "CommissionMonth"("userId", "month");
ALTER TABLE "CommissionMonth" ADD CONSTRAINT "CommissionMonth_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The day a rep signed the commission addendum on paper (reps who e-signed it in RyzeOS don't need one).
CREATE TABLE "CommissionAddendum" (
    "userId" TEXT NOT NULL,
    "signedOn" TEXT NOT NULL,
    "setById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionAddendum_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "CommissionAddendum" ADD CONSTRAINT "CommissionAddendum_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A job can only ever have one true-up, even if Finalize is tapped twice.
CREATE UNIQUE INDEX "Payout_one_trueup_per_job" ON "Payout"("jobId") WHERE "kind" = 'rep_trueup';
