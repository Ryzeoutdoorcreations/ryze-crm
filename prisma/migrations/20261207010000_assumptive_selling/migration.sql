-- Assumptive Selling Mastery (Advanced Sales Mastery Course 13): per-simulation scorecard, stage exercises, turn limit.
ALTER TABLE "AcademyScenario" ADD COLUMN IF NOT EXISTS "rubric" TEXT NOT NULL DEFAULT 'onyx';
ALTER TABLE "AcademyScenario" ADD COLUMN IF NOT EXISTS "stage" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AcademyScenario" ADD COLUMN IF NOT EXISTS "turnLimit" INTEGER;
