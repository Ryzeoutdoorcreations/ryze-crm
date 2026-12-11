-- Brand ambassador home address (managers only) so event mileage is worked out automatically
ALTER TABLE "EventStaff" ADD COLUMN IF NOT EXISTS "homeStreet" TEXT;
ALTER TABLE "EventStaff" ADD COLUMN IF NOT EXISTS "homeCity" TEXT;
ALTER TABLE "EventStaff" ADD COLUMN IF NOT EXISTS "homeState" TEXT;
ALTER TABLE "EventStaff" ADD COLUMN IF NOT EXISTS "homeZip" TEXT;
ALTER TABLE "EventStaff" ADD COLUMN IF NOT EXISTS "homeLat" DOUBLE PRECISION;
ALTER TABLE "EventStaff" ADD COLUMN IF NOT EXISTS "homeLng" DOUBLE PRECISION;
ALTER TABLE "TimeEntry" ADD COLUMN IF NOT EXISTS "milesSource" TEXT;
