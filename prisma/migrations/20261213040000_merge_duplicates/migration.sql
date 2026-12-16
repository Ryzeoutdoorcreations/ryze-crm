-- Merge duplicate customers/leads: pairs marked "Not a duplicate" aren't suggested again
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "notDuplicateOf" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
