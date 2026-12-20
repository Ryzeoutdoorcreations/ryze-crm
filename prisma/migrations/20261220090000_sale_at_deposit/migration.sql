-- David 2026-12-20: a sale counts when the deposit comes in, not at signing. Additive column + backfill.
ALTER TABLE "Contract" ADD COLUMN "depositInAt" TIMESTAMP(3);
CREATE INDEX "Contract_depositInAt_idx" ON "Contract"("depositInAt");

-- No deposit needed, or the deposit was waived: counts from signing.
UPDATE "Contract" SET "depositInAt" = "signedAt"
WHERE "signedAt" IS NOT NULL AND "status" IN ('signed', 'void') AND ("depositAmount" <= 0 OR "depositWaiver" = 'approved');

-- Otherwise: when payments on the contract's invoices first added up to the deposit (never before signing).
WITH p AS (
  SELECT i."contractId", pm."receivedAt",
         SUM(pm."amount") OVER (PARTITION BY i."contractId" ORDER BY pm."receivedAt", pm."id") AS cum
  FROM "Payment" pm JOIN "Invoice" i ON i."id" = pm."invoiceId"
  WHERE i."status" <> 'void' AND i."contractId" IS NOT NULL
), reached AS (
  SELECT p."contractId", MIN(p."receivedAt") AS at
  FROM p JOIN "Contract" k ON k."id" = p."contractId"
  WHERE p.cum >= k."depositAmount" - 0.005
  GROUP BY p."contractId"
)
UPDATE "Contract" c SET "depositInAt" = GREATEST(c."signedAt", r.at)
FROM reached r
WHERE r."contractId" = c."id" AND c."depositInAt" IS NULL AND c."signedAt" IS NOT NULL AND c."status" IN ('signed', 'void');

-- Invoices marked paid without payment rows (older records): deposit is in, but when is unknown, so use signing.
UPDATE "Contract" c SET "depositInAt" = c."signedAt"
WHERE c."depositInAt" IS NULL AND c."signedAt" IS NOT NULL AND c."status" IN ('signed', 'void')
  AND (SELECT COALESCE(SUM(i."paid"), 0) FROM "Invoice" i WHERE i."contractId" = c."id" AND i."status" <> 'void') >= c."depositAmount" - 0.005;
