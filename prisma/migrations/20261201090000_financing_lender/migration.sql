-- Another lender after GoodLeap declines (2026-12-01)
ALTER TABLE "Contract" ADD COLUMN "financingLender" TEXT;
ALTER TABLE "Contract" ADD COLUMN "financingDeclined" TEXT[] DEFAULT ARRAY[]::TEXT[];
