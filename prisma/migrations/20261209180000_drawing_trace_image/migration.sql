-- Site drawing "Add image" to trace over (David 2026-12-09)
ALTER TABLE "SiteDrawing" ADD COLUMN IF NOT EXISTS "traceMime" TEXT;
ALTER TABLE "SiteDrawing" ADD COLUMN IF NOT EXISTS "traceData" BYTEA;
