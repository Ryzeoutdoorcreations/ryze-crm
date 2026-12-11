-- Jobber job instructions (Jobber's work order notes) shown on the job's work order
ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "jobberInstructions" TEXT;
