-- "Start appointment": when (and where) the rep started each appointment
ALTER TABLE "Appointment" ADD COLUMN "startedAt" TIMESTAMP(3);
ALTER TABLE "Appointment" ADD COLUMN "startedLat" DOUBLE PRECISION;
ALTER TABLE "Appointment" ADD COLUMN "startedLng" DOUBLE PRECISION;
ALTER TABLE "Appointment" ADD COLUMN "startedOffline" BOOLEAN NOT NULL DEFAULT false;
